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
//   store-gather <store> <name> [<from run> [<own run>]]  every saved store <name> its lineage does not hold, merged in
//   audit-kept-side <fresh> <kept> <out>  the kept store's recordings with the fresh store's bookkeeping: what an audit converts
//   merge-store <store> <other>         another run's store saved since this one started, merged in: neither run's captures are lost
//   carry-for <inputs> <routes.txt> <out>  the carry plan of a sample's routes, for converting them from the kept recordings
//   carry-decide <inputs> <verdicts> <out> what is carried and what recorded again, from the carry sample's verdicts; the shards
//   keep-helpers <store> <app>          each kind version's shared-helper hashes, kept to name what changed when carried from
//   discard-carried <store> <routes.txt> every carried recording of the kinds these routes carry, dropped from the visits
//   reuse-account <before store> <after store> <record-keys.json> <app> <written.txt>
//                                       per kind, how many routes' recordings were reused and why each other was made again;
//                                       work made again under an unchanged key is a defect (CLAUDE.md, rule 1)
//   reuse-audit <dir>                   every reuse account under <dir>: the totals, and exit 1 when any holds a defect
//   receipt <file> <stage> k=v...       appends a stage's receipt (seconds, cache hit, counts)
//   report <receipts dir> <jobs.json>   the run's table: per stage wall time and cache hits, and end to end
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { appendFile, copyFile, cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { pipeline as streamTo } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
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

type KindEntry = { readonly version: string; readonly dirs: readonly string[]; readonly core?: string; readonly carried?: { readonly from: string; readonly helpers: string } };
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
	/**
	 * Routes the run recorded for: how many reused every kind (none carried), how many held every kind with some carried, not
	 * re-observed, and how many had something recorded again. A carried recording is never counted as reused.
	 */
	readonly routes: { readonly total: number; readonly reused: number; readonly carried?: number; readonly recorded?: number };
	readonly kinds: Readonly<Record<string, { readonly total: number; readonly reused: number; readonly carried?: number; readonly redone: Partial<Record<Redone, number>> }>>;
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
	const kinds: Record<string, { total: number; reused: number; carried: number; redone: Partial<Record<Redone, number>> }> = {};
	const defects: string[] = [];
	let whole = 0;
	let carriedRoutes = 0;
	let total = 0;
	for (const [route, page] of input.pages) {
		const visit = now.get(route);
		if (!visit || visit.page !== page) continue;
		total++;
		let all = true;
		let anyCarried = false;
		const was = prior.get(route);
		for (const [kind, k] of Object.entries(visit.kinds)) {
			const tally = (kinds[kind] ??= { total: 0, reused: 0, carried: 0, redone: {} });
			tally.total++;
			const dirs = k.dirs.map((d) => `${kind}/${d}`);
			const held = dirs.every((d) => input.beforeDirs.has(d));
			if (held && !dirs.some((d) => touched.has(d))) {
				if (k.carried) (tally.carried++, (anyCarried = true));
				else tally.reused++;
				continue;
			}
			all = false;
			const known = entriesOf(was, kind).length > 0;
			const at = was?.page === page ? dirsAt(was, kind, input.versions[kind]) : undefined;
			const why: Redone = held ? 'rewritten' : !was || !known ? 'new' : was.page !== page ? 'page' : !at ? 'code' : at.every((d) => input.beforeDirs.has(`${kind}/${d}`)) ? 'given' : 'lost';
			tally.redone[why] = (tally.redone[why] ?? 0) + 1;
			if (DEFECTS.has(why)) defects.push(`${route} ${kind} ${why}`);
		}
		if (all && anyCarried) carriedRoutes++;
		else if (all) whole++;
	}
	return { routes: { total, reused: whole, carried: carriedRoutes, recorded: total - whole - carriedRoutes }, kinds: Object.fromEntries(Object.entries(kinds).sort(([a], [b]) => (a < b ? -1 : 1))), defects: defects.sort() };
}

/** An account as lines: per kind "reused N of M", what was made again and why, and each defect. */
export function accountLines(account: ReuseAccount): string[] {
	const { total, reused, carried = 0 } = account.routes;
	const recorded = account.routes.recorded ?? total - reused - carried;
	const lines = [`convert: reused ${reused} of ${total} routes, carried ${carried} (held, some recordings carried, not re-observed), re-recorded ${recorded}`];
	for (const [kind, k] of Object.entries(account.kinds)) {
		const why = Object.entries(k.redone).map(([w, n]) => `${w} ${n}`).join(', ');
		lines.push(`  ${kind}: reused ${k.reused} of ${k.total}${k.carried ? `, carried ${k.carried}` : ''}${why ? `; made again: ${why}` : ''}`);
	}
	for (const d of account.defects) lines.push(`  DEFECT, made again under an unchanged key: ${d}`);
	return lines;
}

/** Where a store keeps a kind version's shared-helper hashes, for naming what changed when it is carried from. */
export const helperFile = (kind: string, version: string): string => `${createHash('sha256').update(`${kind}\0${version}`).digest('hex').slice(0, 16)}.json`;

/** The carry sample of a kind held by `routes` routes: all of them up to 21, else a tenth and never fewer than 10. */
export const carrySample = (routes: number): number => (routes <= 21 ? routes : Math.max(10, Math.ceil(routes * 0.1)));

/** The share of the carried recordings re-recorded every run (paid down: all re-observed within about 20 runs). */
export const PAYDOWN_SHARE = 0.05;

const ranked = (items: readonly string[], seed: string) => {
	const rank = (r: string) => createHash('sha256').update(`${seed}\0${r}`).digest('hex');
	return [...items].sort((a, b) => (rank(a) < rank(b) ? -1 : 1));
};

export interface CarryCandidate {
	readonly route: string;
	readonly kind: string;
	/** The version its recordings were made at, which their directories are keyed by. */
	readonly from: string;
}

export interface Split {
	/** Every kind held at its current version: reused (or carried earlier and still carried). */
	readonly hits: string[];
	/** A kind stale for code, page or loss: recorded again. */
	readonly misses: string[];
	/** Held but for kinds whose shared helpers alone changed: carried if their sample converts the same. */
	readonly pending: string[];
	readonly candidates: readonly CarryCandidate[];
	/** Per kind, the routes of its stratified sample, re-recorded and converted both ways before anything is carried. */
	readonly sample: Readonly<Record<string, readonly string[]>>;
	/** Held recordings that are carried, not re-observed (`<route> <kind>`). */
	readonly carried: readonly string[];
}

/**
 * Each page's routes sorted: held (`hits`), recorded again (`misses`), or held but for kinds whose code changed only in shared
 * helpers (`pending`, the kind's version changed and its core did not). A kind is carried only by a stratified sample: per kind,
 * every candidate up to 21, else a tenth and never fewer than 10, seeded.
 */
export function splitRoutes(input: { readonly pages: ReadonlyMap<string, string>; readonly versions: Readonly<Record<string, string>>; readonly cores?: Readonly<Record<string, string>>; readonly visits: readonly Visit[]; readonly exists: (kind: string, dir: string) => boolean; readonly seed: string }): Split {
	const last = new Map(input.visits.map((v) => [v.route, v]));
	const hits: string[] = [];
	const misses: string[] = [];
	const pending: string[] = [];
	const candidates: CarryCandidate[] = [];
	const carried: string[] = [];
	for (const [route, page] of input.pages) {
		const visit = last.get(route);
		const kinds = Object.keys(visit?.kinds ?? {});
		if (page.startsWith('unreachable-') || visit?.page !== page || !kinds.length) {
			misses.push(route);
			continue;
		}
		let stale = false;
		const mine: CarryCandidate[] = [];
		const held: string[] = [];
		for (const kind of kinds) {
			const at = entriesOf(visit, kind).find((e) => e.version === input.versions[kind]);
			if (at && at.dirs.every((d) => input.exists(kind, d))) {
				if (at.carried) held.push(`${route} ${kind}`);
				continue;
			}
			const core = input.cores?.[kind];
			const same = core ? entriesOf(visit, kind).find((e) => e.core === core && e.dirs.every((d) => input.exists(kind, d))) : undefined;
			if (same) mine.push({ route, kind, from: same.carried?.from ?? same.version });
			else stale = true;
		}
		if (stale) misses.push(route);
		else if (mine.length) (pending.push(route), candidates.push(...mine));
		else (hits.push(route), carried.push(...held));
	}
	const sample: Record<string, string[]> = {};
	for (const kind of [...new Set(candidates.map((c) => c.kind))].sort()) {
		const routes = candidates.filter((c) => c.kind === kind).map((c) => c.route);
		sample[kind] = ranked(routes, `${input.seed}\0${kind}`).slice(0, carrySample(routes.length)).sort();
	}
	return { hits, misses, pending, candidates, sample, carried };
}

/** The carried recordings this run pays down: a seeded 5 percent (at least one), recorded again and compared. */
export const paydownPick = (carried: readonly string[], seed: string): string[] => (carried.length ? ranked(carried, `${seed}\0paydown`).slice(0, Math.max(1, Math.ceil(carried.length * PAYDOWN_SHARE))).sort() : []);

/**
 * After the carry sample: the kinds whose sample converted otherwise are stale on every route (their pending routes recorded
 * again); the rest are carried on every pending route outside the sample. `differing`: routes of sample shards that converted
 * otherwise. A pending route with a stale kind is recorded again whole.
 */
export function carryDecision(split: Pick<Split, 'pending' | 'candidates' | 'sample'>, differing: ReadonlySet<string>): { readonly denied: string[]; readonly carry: Record<string, Record<string, string>>; readonly record: string[] } {
	const denied = new Set<string>();
	for (const [kind, routes] of Object.entries(split.sample)) if (routes.some((r) => differing.has(r))) denied.add(kind);
	const sampled = new Set(Object.values(split.sample).flat());
	const record: string[] = [];
	const carry: Record<string, Record<string, string>> = {};
	for (const route of split.pending) {
		const mine = split.candidates.filter((c) => c.route === route);
		// Sampled routes were recorded again by the sample itself: their fresh recordings are taken as captures.
		if (sampled.has(route)) continue;
		if (mine.some((c) => denied.has(c.kind))) {
			record.push(route);
			continue;
		}
		carry[route] = Object.fromEntries(mine.map((c) => [c.kind, c.from]));
	}
	return { denied: [...denied].sort(), carry, record: record.sort() };
}

/** What changed in a kind's shared helpers, by name, from the hashes kept for the version carried from. */
export function helpersChange(before: Readonly<Record<string, string>> | undefined, now: Readonly<Record<string, string>>): string {
	if (!before) return 'shared helpers changed (the earlier helpers were not kept)';
	const changed = [...new Set([...Object.keys(before), ...Object.keys(now)])].filter((id) => before[id] !== now[id]).sort();
	return changed.length ? `shared helpers changed: ${changed.slice(0, 8).join(', ')}${changed.length > 8 ? ` and ${changed.length - 8} more` : ''}` : 'shared helpers changed';
}

/**
 * A paid-down carried recording that converted otherwise discards every carried recording of its kind: each visit's carried
 * entries of the kinds the differing routes carry are dropped, so the next run records them again. Returns how many went.
 */
export async function discardCarried(store: string, differing: readonly string[], visitFile: (route: string) => string): Promise<number> {
	const dir = join(store, 'visits');
	const read = async (name: string) => readFile(join(dir, name), 'utf8').then((x) => JSON.parse(x) as Visit, () => undefined);
	const kinds = new Set<string>();
	for (const route of differing) for (const [kind, e] of Object.entries((await read(visitFile(route)))?.kinds ?? {})) if (e.carried) kinds.add(kind);
	let dropped = 0;
	for (const name of await readdir(dir).catch(() => [] as string[])) {
		const visit = await read(name);
		if (!visit) continue;
		const drop = Object.entries(visit.kinds).filter(([kind, e]) => kinds.has(kind) && e.carried).map(([kind]) => kind);
		if (!drop.length) continue;
		dropped += drop.length;
		await writeFile(join(dir, name), JSON.stringify({ ...visit, kinds: Object.fromEntries(Object.entries(visit.kinds).filter(([kind]) => !drop.includes(kind))) }));
	}
	return dropped;
}

/** Versions of a kind a merged visit keeps (record-key.ts KEPT_VERSIONS). */
const MERGED_VERSIONS = 4;

/**
 * Two runs that save the store one after the other keep both runs' recordings: `other` (the store another run saved since this
 * one started) is merged into `into`. Every recording directory `into` lacks is copied; a route both hold at one page keeps
 * every version either holds of each kind (`into`'s first, up to MERGED_VERSIONS); a route only `other` holds, or holds at
 * another page while `into` never recorded it, comes over whole. Returns what was taken.
 */
export async function mergeStore(into: string, other: string): Promise<{ readonly dirs: number; readonly visits: number }> {
	let dirs = 0;
	let visits = 0;
	for (const entry of await readdir(other, { withFileTypes: true }).catch(() => [])) {
		if (!entry.isDirectory() || entry.name === 'visits') continue;
		for (const d of await readdir(join(other, entry.name)).catch(() => [] as string[])) {
			if (existsSync(join(into, entry.name, d))) continue;
			await mkdir(join(into, entry.name), { recursive: true });
			await cp(join(other, entry.name, d), join(into, entry.name, d), { recursive: true });
			dirs++;
		}
	}
	await mkdir(join(into, 'visits'), { recursive: true });
	for (const name of await readdir(join(other, 'visits')).catch(() => [] as string[])) {
		const theirs = await readFile(join(other, 'visits', name), 'utf8').then((x) => JSON.parse(x) as Visit, () => undefined);
		if (!theirs) continue;
		const mine = await readFile(join(into, 'visits', name), 'utf8').then((x) => JSON.parse(x) as Visit, () => undefined);
		if (mine && mine.page !== theirs.page) continue;
		if (!mine) {
			await writeFile(join(into, 'visits', name), JSON.stringify(theirs));
			visits++;
			continue;
		}
		const earlier: Record<string, KindEntry[]> = {};
		for (const kind of new Set([...Object.keys(mine.kinds), ...Object.keys(mine.earlier ?? {}), ...Object.keys(theirs.kinds), ...Object.keys(theirs.earlier ?? {})])) {
			const all = [...entriesOf(mine, kind), ...entriesOf(theirs, kind)];
			const kept = all.filter((e, i) => all.findIndex((o) => o.version === e.version) === i);
			const rest = kept.filter((e) => e.version !== mine.kinds[kind]?.version).slice(0, mine.kinds[kind] ? MERGED_VERSIONS - 1 : MERGED_VERSIONS);
			if (rest.length) earlier[kind] = rest;
		}
		const merged: Visit = { ...mine, ...(Object.keys(earlier).length ? { earlier } : {}) };
		if (JSON.stringify(merged) !== JSON.stringify(mine)) {
			await writeFile(join(into, 'visits', name), JSON.stringify(merged));
			visits++;
		}
	}
	return { dirs, visits };
}

/** The file at a store's root naming every run whose saved store it holds (gatherStores). */
export const LINEAGE = 'lineage.json';

/**
 * Which saved stores a store holds: every run in `runs`, and, for a store saved before lineages were kept, every store saved
 * no later than `cutoff` (until then each run merged the newest store, so that is all it can claim).
 */
export interface Lineage {
	readonly runs: readonly string[];
	readonly cutoff?: string;
}

/** A store a run saved: its run, when it was saved (ISO time) and its artifact. */
export interface SavedStore {
	readonly run: string;
	readonly created: string;
	readonly artifact: string;
}

const covers = (lineage: Lineage, s: SavedStore): boolean => lineage.runs.includes(s.run) || (lineage.cutoff !== undefined && s.created <= lineage.cutoff);

/** The lineage a store holds: its file, or, for a store saved before lineages were kept, every store up to `from`, the one it was read from. */
export async function readLineage(store: string, from?: SavedStore): Promise<Lineage> {
	const kept = await readFile(join(store, LINEAGE), 'utf8').then((t) => JSON.parse(t) as Lineage, () => undefined);
	if (kept) return kept;
	return from ? { runs: [from.run], cutoff: from.created } : { runs: [] };
}

/**
 * Every saved store's recordings, merged into `store`, so no run's captures are ever lost. Saved stores are never overwritten
 * (each run saves its own), and each names in its lineage every store it merged. So two runs that save at once, neither
 * seeing the other, both stay saved and uncovered, and the next run to gather merges both. Newest first: a store merged
 * covers what it merged, so the rest is usually nothing. `from` is the store `store` was read from; `own` is this run,
 * written into the lineage when this run saves. Returns the runs merged and the lineage written.
 */
export async function gatherStores(store: string, saved: readonly SavedStore[], fetch: (s: SavedStore) => Promise<string>, opts: { readonly from?: SavedStore; readonly own?: string } = {}): Promise<{ readonly merged: string[]; readonly lineage: Lineage }> {
	let lineage = await readLineage(store, opts.from);
	const merged: string[] = [];
	for (;;) {
		const next = [...saved].filter((s) => s.run !== opts.own && !covers(lineage, s)).sort((a, b) => (a.created < b.created ? 1 : a.created > b.created ? -1 : 0))[0];
		if (!next) break;
		const dir = await fetch(next);
		await mkdir(store, { recursive: true });
		await mergeStore(store, dir);
		const theirs = await readLineage(dir, next);
		const cutoffs = [lineage.cutoff, theirs.cutoff].filter((c): c is string => c !== undefined).sort();
		lineage = { runs: [...new Set([...lineage.runs, ...theirs.runs, next.run])].sort(), ...(cutoffs.length ? { cutoff: cutoffs[cutoffs.length - 1] } : {}) };
		merged.push(next.run);
	}
	if (opts.own) lineage = { ...lineage, runs: [...new Set([...lineage.runs, opts.own])].sort() };
	if (merged.length || opts.own) {
		await mkdir(store, { recursive: true });
		await writeFile(join(store, LINEAGE), JSON.stringify(lineage));
	}
	return { merged, lineage };
}

/** Folders of a recordings store that hold no recording (record-key.ts NOT_RECORDINGS; test/pipeline.test.ts holds the two together). */
export const STORE_NOT_RECORDINGS: ReadonlySet<string> = new Set(['costs', 'prerender', 'helpers']);

/** Whether a store entry holds recordings: a folder not in STORE_NOT_RECORDINGS (visits included), or sources.json. */
export const isRecordingEntry = (name: string, isDirectory: boolean): boolean => (isDirectory ? !STORE_NOT_RECORDINGS.has(name) : name === 'sources.json');

/**
 * The store an audit converts the kept recordings from: the fresh store with its recordings swapped for the kept store's,
 * and, for every key the kept store lacks, the fresh recording. So the two converts differ in the reused recordings alone:
 * - the convert's own bookkeeping (readme.json, shared-css.json, the report, ...) is the fresh side's on both. With the kept
 *   store's, README.md differed on every audited shard (pipeline run 48630810829's audit, rerun in 48651442570).
 * - a recording the audited routes need and the kept store never held (a palette's choices, which a whole-site convert
 *   records on the first route that shows it, not on the audited one) is read, not recorded live from the original on the
 *   kept side: live, it differed between two converts of the same kept store (scratch run 48661759149, shard 1).
 * Returns the recording entries taken from the kept store, and how many recordings came from the fresh one.
 */
export async function auditKeptSide(fresh: string, kept: string, out: string): Promise<{ readonly recordings: string[]; readonly fromFresh: number }> {
	await rm(out, { recursive: true, force: true });
	await mkdir(out, { recursive: true });
	for (const entry of await readdir(fresh, { withFileTypes: true }).catch(() => [])) if (!isRecordingEntry(entry.name, entry.isDirectory())) await cp(join(fresh, entry.name), join(out, entry.name), { recursive: true });
	const recordings: string[] = [];
	for (const entry of await readdir(kept, { withFileTypes: true }).catch(() => [])) {
		if (!isRecordingEntry(entry.name, entry.isDirectory())) continue;
		await cp(join(kept, entry.name), join(out, entry.name), { recursive: true });
		recordings.push(entry.name);
	}
	let fromFresh = 0;
	for (const entry of await readdir(fresh, { withFileTypes: true }).catch(() => [])) {
		if (!entry.isDirectory() || entry.name === 'visits' || !isRecordingEntry(entry.name, true)) continue;
		for (const key of await readdir(join(fresh, entry.name)).catch(() => [] as string[])) {
			if (existsSync(join(out, entry.name, key))) continue;
			await cp(join(fresh, entry.name, key), join(out, entry.name, key), { recursive: true });
			fromFresh++;
		}
	}
	return { recordings: recordings.sort(), fromFresh };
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
export async function auditCompare(fresh: string, kept: string, routes: readonly string[], visitFile: (route: string) => string, notes: string[] = []): Promise<string[]> {
	const read = (store: string, route: string) => readFile(join(store, 'visits', visitFile(route)), 'utf8').then((t) => JSON.parse(t) as Visit, () => undefined);
	const out: string[] = [];
	const same = async (route: string, kind: string, d: string) => {
		const files = async (store: string) => (await readdir(join(store, kind, d), { recursive: true }).catch(() => [] as string[])).sort();
		const [fa, fb] = [await files(fresh), await files(kept)];
		if (fa.join('\0') !== fb.join('\0')) out.push(`${route} ${kind} ${d}: files ${fa.join(',')} now, ${fb.join(',')} kept`);
		else for (const f of fa) if (!(await stat(join(fresh, kind, d, f))).isDirectory() && !(await readFile(join(fresh, kind, d, f))).equals(await readFile(join(kept, kind, d, f)))) out.push(`${route} ${kind} ${d}/${f} differs`);
	};
	for (const route of routes) {
		const now = await read(fresh, route);
		const was = await read(kept, route);
		if (!now) {
			out.push(`${route} - not recorded again`);
			continue;
		}
		for (const [kind, k] of Object.entries(now.kinds)) {
			const at = was?.page === now.page ? was : undefined;
			const dirs = dirsAt(at, kind, k.version);
			if (ONCE_FOR_MANY.has(kind) && at) {
				// Recorded once for every route that shows the same control and options, on the first of them by path: the
				// audit converts its routes alone, so it records here what the kept store holds under the route that came first.
				const held = new Set(dirs ?? []);
				for (const d of [...k.dirs].sort()) {
					if (held.has(d) || existsSync(join(kept, kind, d))) await same(route, kind, d);
					else notes.push(`${route} ${kind} ${d}: recorded here alone; a whole-site convert records it on the first route by path that shows it, so the kept store holds it there, under that route's key`);
				}
				const lost = [...held].filter((d) => !k.dirs.includes(d)).sort();
				if (lost.length) out.push(`${route} ${kind} handed other data: directories ${lost.join(' ')} kept and not made again`);
				continue;
			}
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
			for (const d of k.dirs) await same(route, kind, d);
		}
	}
	return out;
}

/**
 * The kinds a whole-site convert records once for many routes (convert's index.ts: a palette's choices, once per control
 * and options shown, on the first route by path that shows them), each under the key of the route it was recorded on.
 */
export const ONCE_FOR_MANY: ReadonlySet<string> = new Set(['choices']);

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

/** The modules `plan` runs (the command, and the usage scan convert.sh runs when plan wrote none): what the plan's key held, every file they import, before it held their declarations (PLAN_DECLARATIONS). */
export const PLAN_ENTRIES = ['src/plan/command.ts', 'src/usage/index.ts'];

/**
 * The same, as the declarations they run: plan's command, and what cli.ts's usage command calls when convert.sh runs it.
 * The plan's key holds their declaration closure (the analyzer's, as a recording kind's key does), not every file their
 * imports reach: through src/check/capture.ts those reach most of check and prefetch, and a change there that the plan
 * never runs (#1023's prefetch recorder, #1042's journeys) made the whole-site run 49020514624 plan again, 1,394 s.
 */
export const PLAN_DECLARATIONS: readonly { readonly file: string; readonly names: readonly string[] }[] = [
	{ file: 'src/plan/command.ts', names: ['planCommand'] },
	{ file: 'src/usage/index.ts', names: ['usagePages'] },
	{ file: 'src/usage/scan.ts', names: ['readUsage', 'scanUsage', 'writeUsage'] },
	{ file: 'src/usage/implement.ts', names: ['implementations', 'readUsageMap'] },
	{ file: 'src/usage/summary.ts', names: ['summarizeUsage'] },
	{ file: 'src/status.ts', names: ['readInventory'] },
	{ file: 'src/library/summary.ts', names: ['readLibraries'] },
];

/** The plan's code, as key parts: its declaration closure. A closure with a load no file was found for keys new every time. */
export async function planCodeParts(root = ROOT): Promise<KeyPart[]> {
	const { declarationClosure } = (await import(pathToFileURL(join(root, 'src/declaration-closure.ts')).href)) as typeof import('../src/declaration-closure.ts');
	const closure = await declarationClosure(PLAN_DECLARATIONS.map((e) => ({ file: join(root, e.file), names: e.names })));
	return [...closure.parts.map(([name, value]) => [`code ${name}`, value] as const), ...(closure.unresolved.length ? [['unresolved', `${closure.unresolved.join('\n')}\n${randomUUID()}`] as const] : [])];
}

const STAGE_KEYS = ['plan', 'emit', 'emit-base', 'build'] as const;
type Stage = (typeof STAGE_KEYS)[number];

/**
 * A stage's key from the files and values it reads. The app's checked-in files, the pinned old site (fetch-old.sh, its old-fixtures.json and samples.json) and
 * the code of the commands each stage runs (their import closures, cli.ts itself included; the plan's by declaration, planCodeParts) go into every key that reads them.
 */
export async function stageKey(stage: Stage, o: { readonly site: string; readonly app: string; readonly values: Readonly<Record<string, string>>; readonly files?: readonly string[] }): Promise<string> {
	const parts: KeyPart[] = [['stage', stage], ...Object.entries(o.values).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [`value ${k}`, v] as const)];
	const add = async (files: readonly string[], prefix: string) => parts.push(...(await fileParts(ROOT, files, prefix)));
	const pinned = [join(ROOT, 'deploy', o.site, 'fetch-old.sh'), join(ROOT, 'deploy', o.site, 'old-fixtures.json'), join(ROOT, o.app, 'scripts', 'convert.sh'), join(ROOT, 'src', 'cli.ts')].filter((f) => existsSync(f));
	if (stage === 'plan') {
		await add(pinned.slice(0, 2), 'pinned');
		await add([join(ROOT, 'deploy', o.site, 'samples.json')].filter((f) => existsSync(f)), 'pinned');
		parts.push(...(await planCodeParts()));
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

/** Runs `cmd` and resolves with what it printed, or, with `to`, once all it printed is written to that file. */
async function run(cmd: string, argv: readonly string[], to?: string): Promise<string> {
	const child = spawn(cmd, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
	let out = '';
	let err = '';
	const written = to ? streamTo(child.stdout, createWriteStream(to)) : undefined;
	if (!to) child.stdout.on('data', (d) => (out += d));
	child.stderr.on('data', (d) => (err += d));
	const code = await new Promise<number | null>((done, fail) => {
		child.on('error', fail);
		child.on('close', done);
	});
	await written;
	if (code !== 0) throw new Error(`${cmd} ${argv.join(' ')}: exit ${code}: ${err.trim().slice(0, 400)}`);
	return out;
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
		let cores: Record<string, string> = {};
		let helperHashes: Record<string, Record<string, string>> = {};
		let readVisits: (store: string) => Promise<Visit[]> = async () => [];
		try {
			const recording = (await import('../src/convert/record-key.ts' as string)) as { fetchPageKey: (origin: string, route: string) => Promise<string>; recordingVersions: (app: string) => Promise<Record<string, { version: string; core?: string; helperHashes?: Record<string, string>; problems: readonly string[] }>>; readVisits: (store: string) => Promise<Visit[]> };
			const found = await recording.recordingVersions(app);
			for (const [kind, v] of Object.entries(found)) if (v.problems.length) console.error(`record-split: the ${kind} recordings are never read back: ${v.problems.join('; ')}`);
			versions = Object.fromEntries(Object.entries(found).map(([kind, v]) => [kind, v.version]));
			// A kind with problems is new every run: never carried.
			cores = Object.fromEntries(Object.entries(found).flatMap(([kind, v]) => (v.core && !v.problems.length ? [[kind, v.core]] : [])));
			helperHashes = Object.fromEntries(Object.entries(found).map(([kind, v]) => [kind, v.helperHashes ?? {}]));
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
		const seed = process.env.GITHUB_RUN_ID ?? 'local';
		const split = splitRoutes({ pages: ordered, versions, cores, visits, exists: (kind, d) => existsSync(join(store, kind, d)), seed });
		const { hits, misses } = split;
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
		// The carry sample: per kind whose shared helpers alone changed, its stratified sample recorded again and converted both ways.
		const helpersOf = async (kind: string, version: string) => readFile(join(store, 'helpers', helperFile(kind, version)), 'utf8').then((x) => JSON.parse(x) as Record<string, string>, () => undefined);
		const labels: Record<string, string> = {};
		for (const c of split.candidates) labels[`${c.kind}\0${c.from}`] ??= helpersChange(await helpersOf(c.kind, c.from), helperHashes[c.kind] ?? {});
		const sampleRoutes = [...new Set(Object.values(split.sample).flat())].sort();
		const carryShards = deal(sampleRoutes, Math.ceil(sampleRoutes.length / 3), await captureCosts(store));
		await mkdir(join(out, 'carry'), { recursive: true });
		for (const [i, shard] of carryShards.entries()) await writeFile(join(out, 'carry', `shard-${i + 1}.txt`), `${shard.join('\n')}\n`);
		await writeFile(join(out, 'carry-plan.json'), JSON.stringify({ versions, pending: split.pending, candidates: split.candidates.map((c) => ({ ...c, helpers: labels[`${c.kind}\0${c.from}`] })), sample: split.sample, misses, shards: Number(n) }));
		await writeFile(join(out, 'costs.json'), JSON.stringify(Object.fromEntries(await captureCosts(store))));
		// The reuse audit (CLAUDE.md, rule 1): a seeded share of the routes reused whole, recorded again from nothing and compared;
		// beside it, a seeded 5 percent of the recordings carried, not re-observed (paid down: all within about 20 runs).
		const paydown = paydownPick(split.carried, seed);
		await writeFile(join(out, 'paydown.txt'), paydown.length ? `${paydown.join('\n')}\n` : '');
		const audit = [...new Set([...auditPick(hits, seed), ...paydown.map((p) => p.slice(0, p.lastIndexOf(' ')))])].sort();
		await writeFile(join(out, 'audit.txt'), audit.length ? `${audit.join('\n')}\n` : '');
		// About three routes a runner: the audit's wall time is about one route's.
		const auditShards = deal(audit, Math.ceil(audit.length / 3), await captureCosts(store));
		await mkdir(join(out, 'audit'), { recursive: true });
		for (const [i, shard] of auditShards.entries()) await writeFile(join(out, 'audit', `shard-${i + 1}.txt`), `${shard.join('\n')}\n`);
		console.log(JSON.stringify({ matrix: shards.map((_, i) => i + 1), audit: auditShards.map((_, i) => i + 1), carry: carryShards.map((_, i) => i + 1), pages: routes.length, hits: hits.length, misses: misses.length, pending: split.pending.length, carried: split.carried.length, paydown: paydown.length, stale: why, keyed, ...(from ? { recordedKeys: taken } : {}), keys: digest([...[...ordered].map(([r, k]) => [r, k] as const), ...Object.entries(versions).map(([kind, v]) => [`recorder ${kind}`, v] as const)]).slice(0, 32) }));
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
	if (command === 'audit-kept-side') {
		const [fresh, kept, out] = rest;
		if (!fresh || !kept || !out) throw new Error('usage: pipeline.ts audit-kept-side <fresh store> <kept store> <out>');
		console.log(JSON.stringify(await auditKeptSide(fresh, kept, out)));
		return;
	}
	if (command === 'merge-store') {
		const [into, other] = rest;
		if (!into || !other) throw new Error('usage: pipeline.ts merge-store <store> <other store>');
		console.log(JSON.stringify(await mergeStore(into, other)));
		return;
	}
	if (command === 'store-gather') {
		const [store, name, from, own] = rest;
		if (!store || !name) throw new Error('usage: pipeline.ts store-gather <store> <artifact name> [<run read from> [<own run>]]');
		const repo = process.env.GITHUB_REPOSITORY;
		if (!repo) throw new Error('store-gather needs GITHUB_REPOSITORY (and GH_TOKEN)');
		const listed = await run('gh', ['api', '--paginate', `repos/${repo}/actions/artifacts?name=${encodeURIComponent(name)}&per_page=100`, '--jq', '.artifacts[] | select(.expired | not) | [(.workflow_run.id | tostring), .created_at, (.id | tostring)] | @tsv']);
		const saved: SavedStore[] = listed.split('\n').filter(Boolean).map((line) => {
			const [r, created, artifact] = line.split('\t');
			return { run: r!, created: created!, artifact: artifact! };
		});
		const work = resolve(process.env.RUNNER_TEMP ?? tmpdir(), 'gathered-stores');
		const fetch = async (s: SavedStore): Promise<string> => {
			const dir = join(work, s.artifact);
			await mkdir(join(dir, 'store'), { recursive: true });
			await run('gh', ['api', `repos/${repo}/actions/artifacts/${s.artifact}/zip`], join(dir, 'store.zip'));
			await run('unzip', ['-q', '-o', join(dir, 'store.zip'), '-d', join(dir, 'archive')]);
			await run('tar', ['--zstd', '-xf', join(dir, 'archive', 'store.tar.zst'), '-C', join(dir, 'store')]);
			return join(dir, 'store');
		};
		const read = from ? (saved.find((s) => s.run === from) ?? { run: from, created: '', artifact: '' }) : undefined;
		const out = await gatherStores(store, saved, fetch, { ...(read ? { from: read } : {}), ...(own ? { own } : {}) });
		await rm(work, { recursive: true, force: true });
		console.log(JSON.stringify({ merged: out.merged, saved: saved.length, covered: out.lineage.runs.length }));
		return;
	}
	if (command === 'carry-for') {
		const [inputs, list, out] = rest;
		if (!inputs || !list || !out) throw new Error('usage: pipeline.ts carry-for <inputs dir> <routes.txt> <out carry.json>');
		const plan = JSON.parse(await readFile(join(inputs, 'carry-plan.json'), 'utf8')) as { versions: Record<string, string>; candidates: (CarryCandidate & { helpers: string })[] };
		const wanted = new Set((await readFile(list, 'utf8')).split('\n').map((s) => s.trim()).filter(Boolean));
		const routes: Record<string, Record<string, { from: string; helpers: string }>> = {};
		for (const c of plan.candidates) if (wanted.has(c.route)) (routes[c.route] ??= {})[c.kind] = { from: c.from, helpers: c.helpers };
		await writeFile(out, JSON.stringify({ versions: plan.versions, routes }));
		return;
	}
	if (command === 'carry-decide') {
		const [inputs, verdicts, out] = rest;
		if (!inputs || !verdicts || !out) throw new Error('usage: pipeline.ts carry-decide <inputs dir> <carry verdicts dir> <out dir>');
		const plan = JSON.parse(await readFile(join(inputs, 'carry-plan.json'), 'utf8')) as { versions: Record<string, string>; pending: string[]; candidates: (CarryCandidate & { helpers: string })[]; sample: Record<string, string[]>; misses: string[]; shards: number };
		// Each sample shard's verdict (carry-verdict-<n>.json); a shard that never reported carries nothing: its routes count as differing.
		const differing = new Set<string>();
		const found = existsSync(verdicts) ? (await treeFiles(verdicts)).filter((x) => /carry-verdict-\d+\.json$/.test(x)) : [];
		for (const name of (await readdir(join(inputs, 'carry')).catch(() => [] as string[])).filter((x) => x.endsWith('.txt'))) {
			const shard = name.slice('shard-'.length, -'.txt'.length);
			const file = found.find((x) => x.endsWith(`carry-verdict-${shard}.json`));
			const v = file ? (JSON.parse(await readFile(join(verdicts, file), 'utf8')) as { same: boolean }) : undefined;
			if (!v?.same) for (const r of (await readFile(join(inputs, 'carry', name), 'utf8')).split('\n').filter(Boolean)) differing.add(r);
		}
		const sampled = [...new Set(Object.values(plan.sample).flat())];
		const decision = carryDecision(plan, differing);
		const label = new Map(plan.candidates.map((c) => [`${c.route}\0${c.kind}`, c.helpers]));
		const routes = Object.fromEntries(Object.entries(decision.carry).map(([route, kinds]) => [route, Object.fromEntries(Object.entries(kinds).map(([kind, from]) => [kind, { from, helpers: label.get(`${route}\0${kind}`) ?? 'shared helpers changed' }]))]));
		await mkdir(join(out, 'shards'), { recursive: true });
		await writeFile(join(out, 'carry.json'), JSON.stringify({ versions: plan.versions, routes }));
		const costs = new Map(Object.entries(JSON.parse(await readFile(join(inputs, 'costs.json'), 'utf8').catch(() => '{}')) as Record<string, number>));
		const record = [...new Set([...plan.misses, ...decision.record])].sort();
		const shards = deal(record, plan.shards, costs);
		for (const [i, shard] of shards.entries()) await writeFile(join(out, 'shards', `shard-${i + 1}.txt`), `${shard.join('\n')}\n`);
		const carriedCount = Object.values(routes).reduce((n, k) => n + Object.keys(k).length, 0);
		console.log(JSON.stringify({ matrix: shards.map((_, i) => i + 1), record: record.length, carried: carriedCount, sampled: sampled.length, differing: [...differing].sort(), denied: decision.denied }));
		return;
	}
	if (command === 'keep-helpers') {
		const [store, app] = rest;
		if (!store || !app) throw new Error('usage: pipeline.ts keep-helpers <store> <app>');
		const recording = (await import('../src/convert/record-key.ts' as string)) as { recordingVersions: (app: string) => Promise<Record<string, { version: string; helperHashes?: Record<string, string> }>> };
		await mkdir(join(store, 'helpers'), { recursive: true });
		for (const [kind, v] of Object.entries(await recording.recordingVersions(app))) await writeFile(join(store, 'helpers', helperFile(kind, v.version)), JSON.stringify(v.helperHashes ?? {}));
		return;
	}
	if (command === 'discard-carried') {
		const [store, listFile] = rest;
		if (!store || !listFile) throw new Error('usage: pipeline.ts discard-carried <store> <routes.txt>');
		const recording = (await import('../src/convert/record-key.ts' as string)) as { visitFile: (route: string) => string };
		const routes = (await readFile(listFile, 'utf8')).split('\n').map((s) => s.trim()).filter(Boolean);
		console.log(`${await discardCarried(store, routes, recording.visitFile)} carried recordings discarded`);
		return;
	}
	if (command === 'audit-compare') {
		const [fresh, kept, keysFile, list] = rest;
		if (!fresh || !kept || !keysFile || !list) throw new Error('usage: pipeline.ts audit-compare <fresh store> <kept store> <record-keys.json> <routes.txt>');
		const recording = (await import('../src/convert/record-key.ts' as string)) as { visitFile: (route: string) => string };
		const routes = (await readFile(list, 'utf8')).split('\n').map((s) => s.trim()).filter(Boolean);
		const notes: string[] = [];
		const differ = await auditCompare(fresh, kept, routes, recording.visitFile, notes);
		console.log(`reuse audit: ${routes.length} reused routes recorded again from nothing, ${differ.length ? `${differ.length} differences` : 'every recording the same'}`);
		for (const d of differ) console.log(`  ${d}`);
		for (const n of notes) console.log(`  note: ${n}`);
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
