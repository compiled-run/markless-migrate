// The pipeline workflow's keys and caches (.github/workflows/pipeline.yml). Every stage keys its work by content, so a
// stage whose inputs are unchanged is read back from the run that made it instead of done again:
//   key plan|emit|emit-base|build ...   one stage's key (see stageKey)
//   record-split <pages.txt> <origin> <store> <n> <out dir> <app> [<captures>]   each page's key; shards of the pages the store lacks a kind of
//   prune <store> <record-keys.json> <app>   drops recordings no current page's visit names at its kind's version
//   copied-parts <app>                  the app's lib/parts files that are copies of parts/ (written beside the converted app)
//   refresh-parts <app> <list>          copies those files from parts/ again (an emit whose only change is in copied parts)
//   audit-compare <fresh store> <kept store> <record-keys.json> <routes.txt>
//                                       the reuse audit: routes recorded again into an empty store against what the kept store
//                                       holds for them; exit 1 naming each recording that differs
//   reuse-account <before store> <after store> <record-keys.json> <app> <written.txt>
//                                       per kind, how many routes' recordings were reused and why each other was made again;
//                                       work made again under an unchanged key is a defect (CLAUDE.md, rule 1)
//   reuse-audit <dir>                   every reuse account under <dir>: the totals, and exit 1 when any holds a defect
//   receipt <file> <stage> k=v...       appends a stage's receipt (seconds, cache hit, counts)
//   report <receipts dir> <jobs.json>   the run's table: per stage wall time and cache hits, and end to end
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { packByCost } from './probe/pack.ts';

const ROOT = resolve(import.meta.dirname, '..');

// Relative specifiers a module loads: static and dynamic imports, re-exports, and files it opens through import.meta.url.
const SPECIFIERS = /(?:\bimport|\bexport)\s[^'"]*?\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]|\bimport\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)|\bimport\s+['"](\.{1,2}\/[^'"]+)['"]|new URL\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g;

export function importsOf(source: string): string[] {
	return [...source.matchAll(SPECIFIERS)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4]!);
}

/** Every file the entries load through relative specifiers, themselves included. A directory URL (parts/) is the stage's to key. */
export async function codeClosure(entries: readonly string[]): Promise<string[]> {
	const seen = new Set<string>();
	const visit = async (file: string): Promise<void> => {
		if (seen.has(file) || !(await stat(file).then((s) => s.isFile(), () => false))) return;
		seen.add(file);
		if (!/\.[cm]?[jt]sx?$/.test(file)) return;
		for (const spec of importsOf(await readFile(file, 'utf8'))) await visit(resolve(dirname(file), spec));
	};
	for (const entry of entries) await visit(resolve(entry));
	return [...seen].sort();
}

/** Files under a directory, relative and sorted, leaving out what `skip` names (a relative path, or a directory's). */
export async function treeFiles(dir: string, skip: (rel: string) => boolean = () => false): Promise<string[]> {
	const out: string[] = [];
	const walk = async (rel: string): Promise<void> => {
		for (const entry of await readdir(join(dir, rel), { withFileTypes: true })) {
			const path = rel ? `${rel}/${entry.name}` : entry.name;
			if (skip(path)) continue;
			if (entry.isDirectory()) await walk(path);
			else if (entry.isFile()) out.push(path);
		}
	};
	await walk('');
	return out.sort();
}

export type KeyPart = readonly [name: string, value: string | Uint8Array];

/** One key from named parts, in the order given: a part's name and length go in with it, so no two lists collide. */
export function digest(parts: Iterable<KeyPart>): string {
	const hash = createHash('sha256');
	for (const [name, value] of parts) {
		const bytes = typeof value === 'string' ? Buffer.from(value) : value;
		hash.update(`${name}\0${bytes.length}\0`).update(bytes);
	}
	return hash.digest('hex');
}

/** Each file by its path from `root` and its bytes. */
export async function fileParts(root: string, files: readonly string[], prefix = 'file'): Promise<KeyPart[]> {
	return Promise.all(files.map(async (f) => [`${prefix} ${relative(root, resolve(root, f))}`, await readFile(resolve(root, f))] as const));
}

// A copied part's registry entry depends on this one fact of its source (convert/parts.ts lists only ports that mount).
const MOUNTS = /^export function mount\b/m;

/**
 * parts/ as emit reads it. `full` is every file's bytes. `base` is what emit reads of a file it only copies (its path, and
 * whether it exports mount); a part the converter imports is in the converter's own closure, bytes and all. Two emits with
 * the same base key differ only in the bytes of copied files, which `refresh-parts` copies again.
 */
export async function partsKeys(partsDir: string, converter: ReadonlySet<string>): Promise<{ readonly full: string; readonly base: string }> {
	const files = await treeFiles(partsDir);
	const full: KeyPart[] = [];
	const base: KeyPart[] = [];
	for (const f of files) {
		const bytes = await readFile(join(partsDir, f));
		full.push([`part ${f}`, bytes]);
		base.push([`part ${f}`, converter.has(join(partsDir, f)) ? bytes : MOUNTS.test(bytes.toString('utf8')) ? 'mounts' : 'copied']);
	}
	return { full: digest(full), base: digest(base) };
}

/** The app's lib/parts files with the bytes of the same path under parts/: the ones emit copied. */
export async function copiedParts(app: string, partsDir: string): Promise<string[]> {
	const dir = join(app, 'lib', 'parts');
	if (!existsSync(dir)) return [];
	const out: string[] = [];
	for (const f of await treeFiles(dir)) {
		const from = join(partsDir, f);
		if (existsSync(from) && (await readFile(from)).equals(await readFile(join(dir, f)))) out.push(f);
	}
	return out;
}

/** Copies each listed file from parts/ into the app's lib/parts again; returns how many changed. */
export async function refreshParts(app: string, partsDir: string, list: readonly string[]): Promise<number> {
	let changed = 0;
	for (const f of list) {
		const from = join(partsDir, f);
		const to = join(app, 'lib', 'parts', f);
		if (!existsSync(from)) throw new Error(`refresh-parts: parts/${f} is gone; this change needs a full emit`);
		const bytes = await readFile(from);
		if (existsSync(to) && (await readFile(to)).equals(bytes)) continue;
		await mkdir(dirname(to), { recursive: true });
		await copyFile(from, to);
		changed++;
	}
	return changed;
}

type KindEntry = { readonly version: string; readonly dirs: readonly string[] };
/** A route's visit (src/convert/record-key.ts Visit): per kind its last version, and the versions recorded before it. */
type Visit = { readonly route: string; readonly page: string; readonly kinds: Readonly<Record<string, KindEntry>>; readonly earlier?: Readonly<Record<string, readonly KindEntry[]>> };
const entriesOf = (visit: Visit | undefined, kind: string): KindEntry[] => [...(visit?.kinds[kind] ? [visit.kinds[kind]] : []), ...(visit?.earlier?.[kind] ?? [])];
/** The directories a visit holds of a kind at `version` (record-key.ts dirsAt). */
const dirsAt = (visit: Visit | undefined, kind: string, version: string | undefined): readonly string[] | undefined => (version === undefined ? undefined : entriesOf(visit, kind).find((e) => e.version === version)?.dirs);

/**
 * A page is in the store when it was last recorded from the page it is now, and every kind it was recorded for is there
 * under that kind's current version. A kind it needs only now, or data a recorder is handed that changed with a kind
 * recorded again, is recorded by whichever convert reads the page next.
 */
export async function recordHits(pages: ReadonlyMap<string, string>, store: string, versions: Readonly<Record<string, string>>, visits: readonly Visit[]): Promise<{ readonly hits: string[]; readonly misses: string[] }> {
	const last = new Map(visits.map((v) => [v.route, v]));
	const hits: string[] = [];
	const misses: string[] = [];
	for (const [route, page] of pages) {
		const visit = last.get(route);
		const kinds = Object.entries(visit?.kinds ?? {});
		// A kind is held at its current version, whether the visit's last recording of it or an earlier one (another branch's code ran since).
		const held = !page.startsWith('unreachable-') && visit?.page === page && kinds.length > 0 && kinds.every(([kind]) => dirsAt(visit, kind, versions[kind])?.every((d) => existsSync(join(store, kind, d))));
		(held ? hits : misses).push(route);
	}
	return { hits, misses };
}

/**
 * Why a route's recording of one kind was made again rather than reused: `new` (the route or the kind was never recorded),
 * `page` (the old page answered otherwise), `code` (the kind's recorder version changed), `given` (the same page and version,
 * but the data its recorder is handed changed, so it went into another directory). Two are defects of the key or the store,
 * work made again although nothing it is keyed by changed: `lost` (the store had dropped a directory its visit names) and
 * `rewritten` (a recorder wrote again into a directory kept under the same key).
 */
export type Redone = 'new' | 'page' | 'code' | 'given' | 'lost' | 'rewritten';
export const DEFECTS: ReadonlySet<Redone> = new Set(['lost', 'rewritten']);

export interface ReuseAccount {
	/** Routes the run recorded for, and how many of them reused every kind. */
	readonly routes: { readonly total: number; readonly reused: number };
	readonly kinds: Readonly<Record<string, { readonly total: number; readonly reused: number; readonly redone: Partial<Record<Redone, number>> }>>;
	/** Each defect: `<route> <kind> <why>`. */
	readonly defects: readonly string[];
}

/**
 * What a convert reused: each route's recordings after the run (its visit in `after`) against the store it started from
 * (`before`, its visits and the directories it held). A recording is reused when every directory its visit names was in the
 * store before and nothing was written into one this run (`written`: store-relative paths of the files the run wrote).
 */
export function reuseAccount(input: { readonly pages: ReadonlyMap<string, string>; readonly versions: Readonly<Record<string, string>>; readonly before: readonly Visit[]; readonly beforeDirs: ReadonlySet<string>; readonly after: readonly Visit[]; readonly written: readonly string[] }): ReuseAccount {
	const prior = new Map(input.before.map((v) => [v.route, v]));
	const now = new Map(input.after.map((v) => [v.route, v]));
	const touched = new Set(input.written.map((f) => f.split('/').slice(0, 2).join('/')));
	const kinds: Record<string, { total: number; reused: number; redone: Partial<Record<Redone, number>> }> = {};
	const defects: string[] = [];
	let whole = 0;
	let total = 0;
	for (const [route, page] of input.pages) {
		const visit = now.get(route);
		if (!visit || visit.page !== page) continue;
		total++;
		let all = true;
		const was = prior.get(route);
		for (const [kind, k] of Object.entries(visit.kinds)) {
			const tally = (kinds[kind] ??= { total: 0, reused: 0, redone: {} });
			tally.total++;
			const dirs = k.dirs.map((d) => `${kind}/${d}`);
			const held = dirs.every((d) => input.beforeDirs.has(d));
			if (held && !dirs.some((d) => touched.has(d))) {
				tally.reused++;
				continue;
			}
			all = false;
			const known = entriesOf(was, kind).length > 0;
			const at = was?.page === page ? dirsAt(was, kind, input.versions[kind]) : undefined;
			const why: Redone = held ? 'rewritten' : !was || !known ? 'new' : was.page !== page ? 'page' : !at ? 'code' : at.every((d) => input.beforeDirs.has(`${kind}/${d}`)) ? 'given' : 'lost';
			tally.redone[why] = (tally.redone[why] ?? 0) + 1;
			if (DEFECTS.has(why)) defects.push(`${route} ${kind} ${why}`);
		}
		if (all) whole++;
	}
	return { routes: { total, reused: whole }, kinds: Object.fromEntries(Object.entries(kinds).sort(([a], [b]) => (a < b ? -1 : 1))), defects: defects.sort() };
}

/** An account as lines: per kind "reused N of M", what was made again and why, and each defect. */
export function accountLines(account: ReuseAccount): string[] {
	const lines = [`convert: ${account.routes.reused} of ${account.routes.total} routes reused every recording`];
	for (const [kind, k] of Object.entries(account.kinds)) {
		const why = Object.entries(k.redone).map(([w, n]) => `${w} ${n}`).join(', ');
		lines.push(`  ${kind}: reused ${k.reused} of ${k.total}${why ? `; made again: ${why}` : ''}`);
	}
	for (const d of account.defects) lines.push(`  DEFECT, made again under an unchanged key: ${d}`);
	return lines;
}

/** The reuse audit's share of the routes a run reuses whole: recorded again from nothing, each convert. */
export const AUDIT_SHARE = 0.05;

/** A seeded pick of `share` of `routes` (at least one when there are any), the same for the same seed. */
export function auditPick(routes: readonly string[], seed: string, share = AUDIT_SHARE): string[] {
	if (!routes.length) return [];
	const n = Math.max(1, Math.ceil(routes.length * share));
	const rank = (r: string) => createHash('sha256').update(`${seed}\0${r}`).digest('hex');
	return [...routes].sort((a, b) => (rank(a) < rank(b) ? -1 : 1)).slice(0, n).sort();
}

/**
 * The reuse audit: each audited route's recordings made again into an empty store (`fresh`) against the kept ones. Each
 * kind the kept visit holds at the version the fresh one was made at must name the same directories (the same key: the same
 * page, code and data handed), each holding the same files byte for byte. Each difference, as `<route> <kind> <what>`.
 */
export async function auditCompare(fresh: string, kept: string, routes: readonly string[], visitFile: (route: string) => string): Promise<string[]> {
	const read = (store: string, route: string) => readFile(join(store, 'visits', visitFile(route)), 'utf8').then((t) => JSON.parse(t) as Visit, () => undefined);
	const out: string[] = [];
	for (const route of routes) {
		const now = await read(fresh, route);
		const was = await read(kept, route);
		if (!now) {
			out.push(`${route} - not recorded again`);
			continue;
		}
		for (const [kind, k] of Object.entries(now.kinds)) {
			const dirs = dirsAt(was?.page === now.page ? was : undefined, kind, k.version);
			if (!dirs) {
				out.push(`${route} ${kind} not kept at this version (the page or the code changed: not a reused recording)`);
				continue;
			}
			const a = [...k.dirs].sort().join(' ');
			const b = [...dirs].sort().join(' ');
			if (a !== b) {
				out.push(`${route} ${kind} handed other data: directories ${a} now, ${b} kept`);
				continue;
			}
			for (const d of k.dirs) {
				const files = async (store: string) => (await readdir(join(store, kind, d), { recursive: true }).catch(() => [] as string[])).sort();
				const [fa, fb] = [await files(fresh), await files(kept)];
				if (fa.join('\0') !== fb.join('\0')) out.push(`${route} ${kind} ${d}: files ${fa.join(',')} now, ${fb.join(',')} kept`);
				else for (const f of fa) if (!(await stat(join(fresh, kind, d, f))).isDirectory() && !(await readFile(join(fresh, kind, d, f))).equals(await readFile(join(kept, kind, d, f)))) out.push(`${route} ${kind} ${d}/${f} differs`);
			}
		}
	}
	return out;
}

/** The recording directories the current pages' visits name, at each kind's current version (`<kind>/<key>`): what prune keeps. */
export function storeKeeps(pages: ReadonlyMap<string, string>, versions: Readonly<Record<string, string>>, visits: readonly Visit[]): Set<string> {
	const keep = new Set<string>();
	// Every version a current page's visit remembers (up to KEPT_VERSIONS a kind), not only this code's: another branch's or a revert's recordings stay.
	for (const v of visits) if (pages.get(v.route) === v.page) for (const kind of new Set([...Object.keys(v.kinds), ...Object.keys(v.earlier ?? {})])) for (const e of entriesOf(v, kind)) for (const d of e.dirs) keep.add(`${kind}/${d}`);
	return keep;
}

/** Drops every recording under a kind's folder that `keep` does not name, and the visits of routes not in `pages`. */
export async function pruneStore(store: string, kinds: readonly string[], keep: ReadonlySet<string>, pages: ReadonlyMap<string, string>, visitFile: (route: string) => string): Promise<{ readonly kept: number; readonly dropped: number }> {
	let kept = 0;
	let dropped = 0;
	if (!existsSync(store)) return { kept, dropped };
	for (const kind of kinds) {
		for (const entry of await readdir(join(store, kind)).catch(() => [] as string[])) {
			if (keep.has(`${kind}/${entry}`)) kept++;
			else {
				await rm(join(store, kind, entry), { recursive: true, force: true });
				dropped++;
			}
		}
	}
	const current = new Set([...pages.keys()].map(visitFile));
	for (const name of await readdir(join(store, 'visits')).catch(() => [] as string[])) if (!current.has(name)) await rm(join(store, 'visits', name), { force: true });
	return { kept, dropped };
}

/**
 * Pages packed into at most n shards, none of them empty: longest first onto the least loaded shard, by what each page's
 * capture last cost (one not measured counts as the median; with none measured, dealt in turn).
 */
export function deal(items: readonly string[], n: number, costs: ReadonlyMap<string, number> = new Map()): string[][] {
	return items.length ? packByCost(items, costs, Math.max(1, Math.min(n, items.length))).filter((s) => s.length) : [];
}

/** What each page's capture cost on the run that last captured it: the files convert --capture-only writes under costs/. */
export async function captureCosts(store: string): Promise<Map<string, number>> {
	const costs = new Map<string, number>();
	for (const name of await readdir(join(store, 'costs')).catch(() => [] as string[])) {
		const cost = await readFile(join(store, 'costs', name), 'utf8').then((t) => JSON.parse(t) as { route?: unknown; seconds?: unknown }).catch(() => undefined);
		if (typeof cost?.route === 'string' && typeof cost.seconds === 'number') costs.set(cost.route, cost.seconds);
	}
	return costs;
}

export interface Receipt {
	readonly stage: string;
	readonly seconds?: number;
	readonly hit?: string;
	readonly [k: string]: string | number | undefined;
}

export interface Job {
	readonly name: string;
	readonly conclusion: string | null;
	readonly started_at: string | null;
	readonly completed_at: string | null;
}

// The workflow's jobs in stage order, by the name each matrix job starts with.
export const STAGES: readonly (readonly [stage: string, prefix: string])[] = [
	['keys and plan', 'prepare'],
	['capture', 'capture'],
	['emit', 'emit'],
	['build', 'build'],
	['check select', 'check-select'],
	['check', 'check /'],
	['deploy', 'deploy'],
];

const at = (s: string | null) => (s ? Date.parse(s) : NaN);
const mmss = (ms: number) => (Number.isFinite(ms) ? `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')}` : '–');

/** Per stage: its jobs' wall time (first start to last end), runner time, and what its receipts say; then end to end. */
export function report(receipts: readonly Receipt[], jobs: readonly Job[]): string {
	const rows: string[] = [];
	let first = Infinity;
	let last = -Infinity;
	for (const [stage, prefix] of STAGES) {
		const mine = jobs.filter((j) => j.name === prefix || j.name.startsWith(`${prefix} `) || j.name.startsWith(`${prefix} (`) || (prefix.endsWith('/') && j.name.startsWith(prefix)));
		const ran = mine.filter((j) => j.conclusion !== 'skipped' && j.started_at && j.completed_at);
		const start = Math.min(...ran.map((j) => at(j.started_at)));
		const end = Math.max(...ran.map((j) => at(j.completed_at)));
		if (ran.length) {
			first = Math.min(first, start);
			last = Math.max(last, end);
		}
		const runner = ran.reduce((sum, j) => sum + at(j.completed_at) - at(j.started_at), 0);
		const notes = receipts
			.filter((r) => r.stage === stage)
			.map((r) =>
				Object.entries(r)
					.filter(([k, v]) => k !== 'stage' && v !== undefined && v !== '')
					.map(([k, v]) => `${k} ${v}`)
					.join(', '),
			)
			.filter(Boolean);
		const state = !mine.length ? 'not in this run' : !ran.length ? 'skipped' : [...new Set(ran.map((j) => j.conclusion ?? 'running'))].join('/');
		rows.push(`| ${stage} | ${ran.length ? mmss(end - start) : '–'} | ${ran.length > 1 ? `${ran.length} jobs, ${mmss(runner)}` : ran.length ? mmss(runner) : '–'} | ${state} | ${notes.join('; ').replace(/\|/g, '/')} |`);
	}
	return [`End to end: ${Number.isFinite(first) ? mmss(last - first) : '–'} (first job start to last job end)`, '', '| Stage | Wall | Runner time | Result | Receipts |', '|---|---:|---:|---|---|', ...rows, ''].join('\n');
}

/** What `plan` runs: the command (src/cli.ts only hands it its arguments) and the usage scan convert.sh runs when plan wrote none. */
export const PLAN_ENTRIES = ['src/plan/command.ts', 'src/usage/index.ts'];

const STAGE_KEYS = ['plan', 'emit', 'emit-base', 'build'] as const;
type Stage = (typeof STAGE_KEYS)[number];

/**
 * A stage's key from the files and values it reads. The app's checked-in files, the pinned old site (fetch-old.sh, its old-fixtures.json and samples.json) and
 * the code of the commands each stage runs (their import closures, cli.ts itself included) go into every key that reads them.
 */
export async function stageKey(stage: Stage, o: { readonly site: string; readonly app: string; readonly values: Readonly<Record<string, string>>; readonly files?: readonly string[] }): Promise<string> {
	const parts: KeyPart[] = [['stage', stage], ...Object.entries(o.values).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [`value ${k}`, v] as const)];
	const add = async (files: readonly string[], prefix: string) => parts.push(...(await fileParts(ROOT, files, prefix)));
	const pinned = [join(ROOT, 'deploy', o.site, 'fetch-old.sh'), join(ROOT, 'deploy', o.site, 'old-fixtures.json'), join(ROOT, o.app, 'scripts', 'convert.sh'), join(ROOT, 'src', 'cli.ts')].filter((f) => existsSync(f));
	if (stage === 'plan') {
		await add(pinned.slice(0, 2), 'pinned');
		await add([join(ROOT, 'deploy', o.site, 'samples.json')].filter((f) => existsSync(f)), 'pinned');
		await add(await codeClosure(PLAN_ENTRIES.map((f) => join(ROOT, f))), 'code');
	} else if (stage === 'emit' || stage === 'emit-base') {
		await add(pinned, 'pinned');
		// What convert.sh runs into the app: the convert, the handler ledger it writes after the pages, and the cache rules.
		const converter = await codeClosure([join(ROOT, 'src/convert/index.ts'), join(ROOT, 'src/ledger/index.ts'), join(ROOT, 'src/cache/cli.ts')]);
		await add(converter, 'code');
		const keys = await partsKeys(join(ROOT, 'parts'), new Set(converter));
		parts.push(['parts', stage === 'emit' ? keys.full : keys.base]);
		const tracked = (o.files ?? []).map((f) => join(ROOT, f));
		await add(tracked, 'app');
	} else {
		// The converted app as built: everything but what the install, the recordings and the build itself write.
		const app = join(ROOT, o.app);
		const skip = (rel: string) => /^(node_modules|\.vercel|\.output|\.nitro|dist|\.migrate\/(convert|reuse|cache|slow-network|check-progress)|\.migrate\/shots)(\/|$)/.test(rel) || /(^|\/)node_modules(\/|$)/.test(rel);
		parts.push(...(await fileParts(app, await treeFiles(app, skip), 'app')));
		await add([join(ROOT, o.app, 'scripts', 'link-markless.sh'), join(ROOT, o.app, 'scripts', 'link-markless.mjs')].filter((f) => existsSync(f)), 'pinned');
		await add(await codeClosure([join(ROOT, 'src/cache/cli.ts')]), 'code');
	}
	return digest(parts);
}

function args(list: readonly string[]): { readonly positional: string[]; readonly values: Record<string, string> } {
	const positional: string[] = [];
	const values: Record<string, string> = {};
	for (const a of list) {
		const m = /^([\w-]+)=(.*)$/s.exec(a);
		if (m) values[m[1]!] = m[2]!;
		else positional.push(a);
	}
	return { positional, values };
}

async function main(): Promise<void> {
	const [command, ...rest] = process.argv.slice(2);
	if (command === 'key') {
		// key <stage> <site> <app> [<file of app files>] [name=value ...]
		const { positional, values } = args(rest);
		const [stage, site, app, list] = positional;
		if (!STAGE_KEYS.includes(stage as Stage) || !site || !app) throw new Error(`usage: pipeline.ts key ${STAGE_KEYS.join('|')} <site> <app> [<file list>] [name=value...]`);
		const files = list ? (await readFile(list, 'utf8')).split('\n').filter(Boolean) : undefined;
		console.log((await stageKey(stage as Stage, { site, app, values, ...(files ? { files } : {}) })).slice(0, 32));
		return;
	}
	if (command === 'record-split') {
		const [pages, origin, store, n, out, app, from] = rest;
		if (!pages || !origin || !store || !n || !out || !app) throw new Error('usage: pipeline.ts record-split <pages.txt> <origin> <store> <n> <out dir> <app> [<captures of an earlier run>]');
		const routes = (await readFile(pages, 'utf8')).split('\n').map((s) => s.trim()).filter(Boolean);
		const keys = new Map<string, string>();
		let keyed = false;
		let versions: Record<string, string> = {};
		let readVisits: (store: string) => Promise<Visit[]> = async () => [];
		try {
			const recording = (await import('../src/convert/record-key.ts' as string)) as { fetchPageKey: (origin: string, route: string) => Promise<string>; recordingVersions: (app: string) => Promise<Record<string, { version: string; problems: readonly string[] }>>; readVisits: (store: string) => Promise<Visit[]> };
			const found = await recording.recordingVersions(app);
			for (const [kind, v] of Object.entries(found)) if (v.problems.length) console.error(`record-split: the ${kind} recordings are never read back: ${v.problems.join('; ')}`);
			versions = Object.fromEntries(Object.entries(found).map(([kind, v]) => [kind, v.version]));
			readVisits = recording.readVisits;
			const queue = [...routes];
			await Promise.all(
				Array.from({ length: 8 }, async () => {
					for (let r = queue.shift(); r !== undefined; r = queue.shift()) keys.set(r, await recording.fetchPageKey(origin, r));
				}),
			);
			keyed = true;
		} catch (error) {
			if ((error as { code?: string }).code !== 'ERR_MODULE_NOT_FOUND') throw error;
			for (const r of routes) keys.set(r, `unreachable-${createHash('sha256').update(r).digest('hex').slice(0, 8)}`);
		}
		// A run's own captures, made by its shards before this run took them over: each route keeps the page it was recorded from.
		let taken = 0;
		if (from) for (const v of await readVisits(from)) if (keys.has(v.route) && keys.get(v.route) !== v.page) (keys.set(v.route, v.page), taken++);
		const ordered = new Map(routes.map((r) => [r, keys.get(r)!]));
		const visits = await readVisits(store);
		const { hits, misses } = await recordHits(ordered, store, versions, visits);
		// Of the pages to record, why: a page never recorded or changed records every kind; otherwise the kinds whose code changed.
		const last = new Map(visits.map((v) => [v.route, v]));
		const why: Record<string, number> = {};
		for (const route of misses) {
			const v = last.get(route);
			const stale = v && v.page === ordered.get(route) ? Object.keys(v.kinds).filter((kind) => !dirsAt(v, kind, versions[kind])?.every((d) => existsSync(join(store, kind, d)))) : ['page'];
			for (const kind of stale) why[kind] = (why[kind] ?? 0) + 1;
		}
		const shards = deal(misses, Number(n), await captureCosts(store));
		await mkdir(join(out, 'shards'), { recursive: true });
		for (const [i, shard] of shards.entries()) await writeFile(join(out, 'shards', `shard-${i + 1}.txt`), `${shard.join('\n')}\n`);
		await writeFile(join(out, 'record-keys.json'), `${JSON.stringify(Object.fromEntries(ordered), null, 1)}\n`);
		await writeFile(join(out, 'misses.txt'), misses.length ? `${misses.join('\n')}\n` : '');
		// The reuse audit (CLAUDE.md, rule 1): a seeded share of the routes reused whole, recorded again from nothing and compared.
		const audit = auditPick(hits, process.env.GITHUB_RUN_ID ?? 'local');
		await writeFile(join(out, 'audit.txt'), audit.length ? `${audit.join('\n')}\n` : '');
		// About three routes a runner: the audit's wall time is about one route's.
		const auditShards = deal(audit, Math.ceil(audit.length / 3), await captureCosts(store));
		await mkdir(join(out, 'audit'), { recursive: true });
		for (const [i, shard] of auditShards.entries()) await writeFile(join(out, 'audit', `shard-${i + 1}.txt`), `${shard.join('\n')}\n`);
		console.log(JSON.stringify({ matrix: shards.map((_, i) => i + 1), audit: auditShards.map((_, i) => i + 1), pages: routes.length, hits: hits.length, misses: misses.length, stale: why, keyed, ...(from ? { recordedKeys: taken } : {}), keys: digest([...[...ordered].map(([r, k]) => [r, k] as const), ...Object.entries(versions).map(([kind, v]) => [`recorder ${kind}`, v] as const)]).slice(0, 32) }));
		return;
	}
	if (command === 'prune') {
		const [store, keysFile, app] = rest;
		if (!store || !keysFile || !app) throw new Error('usage: pipeline.ts prune <store> <record-keys.json> <app>');
		const recording = (await import('../src/convert/record-key.ts' as string)) as { recorderVersions: (app: string) => Promise<Record<string, string>>; readVisits: (store: string) => Promise<Visit[]>; visitFile: (route: string) => string };
		const versions = await recording.recorderVersions(app);
		const pages = new Map(Object.entries(JSON.parse(await readFile(keysFile, 'utf8')) as Record<string, string>));
		const keep = storeKeeps(pages, versions, await recording.readVisits(store));
		console.log(JSON.stringify(await pruneStore(store, Object.keys(versions), keep, pages, recording.visitFile)));
		return;
	}
	if (command === 'copied-parts') {
		const [app] = rest;
		if (!app) throw new Error('usage: pipeline.ts copied-parts <app>');
		console.log((await copiedParts(app, join(ROOT, 'parts'))).join('\n'));
		return;
	}
	if (command === 'refresh-parts') {
		const [app, list] = rest;
		if (!app || !list) throw new Error('usage: pipeline.ts refresh-parts <app> <list>');
		console.log(await refreshParts(app, join(ROOT, 'parts'), (await readFile(list, 'utf8')).split('\n').filter(Boolean)));
		return;
	}
	if (command === 'receipt') {
		const [file, stage, ...kv] = rest;
		if (!file || !stage) throw new Error('usage: pipeline.ts receipt <file> <stage> name=value...');
		const { values } = args(kv);
		const receipt: Record<string, string | number> = { stage };
		for (const [k, v] of Object.entries(values)) receipt[k] = /^\d+(\.\d+)?$/.test(v) ? Number(v) : v;
		await mkdir(dirname(resolve(file)), { recursive: true });
		await appendFile(file, `${JSON.stringify(receipt)}\n`);
		return;
	}
	if (command === 'audit-compare') {
		const [fresh, kept, keysFile, list] = rest;
		if (!fresh || !kept || !keysFile || !list) throw new Error('usage: pipeline.ts audit-compare <fresh store> <kept store> <record-keys.json> <routes.txt>');
		const recording = (await import('../src/convert/record-key.ts' as string)) as { visitFile: (route: string) => string };
		const routes = (await readFile(list, 'utf8')).split('\n').map((s) => s.trim()).filter(Boolean);
		const differ = await auditCompare(fresh, kept, routes, recording.visitFile);
		console.log(`reuse audit: ${routes.length} reused routes recorded again from nothing, ${differ.length ? `${differ.length} differences` : 'every recording the same'}`);
		for (const d of differ) console.log(`  ${d}`);
		if (differ.length) {
			console.log(`::error::The reuse audit found recordings that differ from the kept ones under the same key (CLAUDE.md, rule 1): the key misses something these recordings depend on. ${differ.slice(0, 5).join('; ')}`);
			process.exitCode = 1;
		}
		return;
	}
	if (command === 'reuse-account') {
		const [before, after, keysFile, app, writtenFile] = rest;
		if (!before || !after || !keysFile || !app || !writtenFile) throw new Error('usage: pipeline.ts reuse-account <before store> <after store> <record-keys.json> <app> <written.txt>');
		const recording = (await import('../src/convert/record-key.ts' as string)) as { recorderVersions: (app: string) => Promise<Record<string, string>>; readVisits: (store: string) => Promise<Visit[]> };
		const versions = await recording.recorderVersions(app);
		const beforeDirs = new Set<string>();
		for (const kind of Object.keys(versions)) for (const d of await readdir(join(before, kind)).catch(() => [] as string[])) beforeDirs.add(`${kind}/${d}`);
		const pages = new Map(Object.entries(JSON.parse(await readFile(keysFile, 'utf8')) as Record<string, string>));
		const written = (await readFile(writtenFile, 'utf8')).split('\n').map((l) => l.trim().replace(/^\.\//, '')).filter(Boolean);
		console.log(JSON.stringify(reuseAccount({ pages, versions, before: await recording.readVisits(before), beforeDirs, after: await recording.readVisits(after), written })));
		return;
	}
	if (command === 'reuse-audit') {
		const [dir] = rest;
		if (!dir) throw new Error('usage: pipeline.ts reuse-audit <dir>');
		const accounts = existsSync(dir) ? (await treeFiles(dir)).filter((f) => f.endsWith('convert-reuse.json')) : [];
		let defects = 0;
		for (const f of accounts) {
			const account = JSON.parse(await readFile(join(dir, f), 'utf8')) as ReuseAccount;
			for (const line of accountLines(account)) console.log(line);
			defects += account.defects.length;
		}
		if (!accounts.length) console.log('convert: no reuse account (no convert ran, or it kept a converted app)');
		if (defects) {
			console.log(`::error::${defects} recordings were made again although nothing they are keyed by changed (CLAUDE.md, rule 1): the store lost them or a recorder rewrote a kept one. Fix the store or the key.`);
			process.exitCode = 1;
		}
		return;
	}
	if (command === 'report') {
		const [dir, jobsFile] = rest;
		if (!dir || !jobsFile) throw new Error('usage: pipeline.ts report <receipts dir> <jobs.json>');
		const receipts: Receipt[] = [];
		if (existsSync(dir)) for (const f of await treeFiles(dir)) if (f.endsWith('.jsonl')) receipts.push(...(await readFile(join(dir, f), 'utf8')).split('\n').filter(Boolean).map((l) => JSON.parse(l) as Receipt));
		const jobs = (JSON.parse(await readFile(jobsFile, 'utf8')) as { jobs: Job[] }).jobs;
		console.log(report(receipts, jobs));
		return;
	}
	console.error('usage: pipeline.ts key | record-split | prune | copied-parts | refresh-parts | reuse-account | reuse-audit | receipt | report');
	process.exit(2);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
