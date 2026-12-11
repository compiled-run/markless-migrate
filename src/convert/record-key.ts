// Where a route's recordings are kept: each kind under a key of its old page, the code that records it, and the data its recorder is handed.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { ROOT } from '../code-closure.ts';
import { declarationClosure, type DeclarationClosure, type ParsedFiles } from '../declaration-closure.ts';
import { visitorHeaders, visitorKey, type Visitor } from './capture-env.ts';
import { INDEX, recordingFacts, STORE, type RecorderEntry, type RecordingFacts } from './record-facts.ts';
import { ClosureProject, SpanIndex, type Span } from './record-reads.ts';

/**
 * The store's layout (its folders and visits): a store written in another is emptied of its recordings once, never read. Not
 * part of any kind's version: a recording's format is its recorders' code, which each kind's version already holds, so a
 * change of layout must not make every kind's recordings stale (CLAUDE.md, rule 1); bump it only with a layout change that
 * old stores cannot be read in.
 */
export const RECORDING_VERSION = 5;
/** What every kind's version starts with: frozen at the layout the versions were first made in, so no layout bump changes one. */
const VERSION_FORMAT = '5';
/** How many versions of a kind each route's visit remembers: recordings of a version another branch or a revert still runs are kept. */
export const KEPT_VERSIONS = 4;

// Next.js streams the head: the same page can come with its meta tags in another order.
const HEAD = /<head\b[^>]*>([\s\S]*?)<\/head>/i;
const TAGS = /<(?:meta|link|title|script|style)\b[\s\S]*?(?:<\/(?:title|script|style)>|\/?>)/gi;
// Tags whose order changes nothing; a stylesheet's or a script's order is the cascade's and the page's.
const UNORDERED = /^<(?:meta|title)\b/i;

/** The old page as the key reads it: its status and server HTML, the head's meta and title tags in any order. */
export function oldPageSource(status: number, html: string): string {
	const inner = HEAD.exec(html)?.[1];
	if (inner === undefined) return `${status}\n${html}`;
	const tags = [...inner.matchAll(TAGS)].map((m) => m[0]);
	const head = [...tags.filter((t) => UNORDERED.test(t)).sort(), ...tags.filter((t) => !UNORDERED.test(t))].join('');
	return `${status}\n${html.replace(inner, head)}`;
}

/**
 * The key of a route's old page as its origin serves it (`<status>.<hash>`), which each kind of its recordings is kept
 * under. `visitor` is who it was visited as (`visitorKey`): empty for an anonymous visit, whose key it leaves as it was.
 */
export function pageKey(origin: string, route: string, status: number, html: string, visitor = ''): string {
	return `${status}.${createHash('sha256').update(`record ${new URL(origin).origin} ${route}\n`).update(visitor ? `visitor ${visitor}\n` : '').update(oldPageSource(status, html)).digest('base64url')}`;
}

/** The status the page answered the request its key was made from; none for a page that did not answer. */
export function pageStatus(page: string): number | undefined {
	const status = Number(page.slice(0, page.indexOf('.')));
	return page.indexOf('.') > 0 && Number.isInteger(status) ? status : undefined;
}

/** The key of a route's old page, from one plain request for it (no browser) as `visitor`. An unreachable page's key matches nothing kept. */
export async function fetchPageKey(origin: string, route: string, visitor?: Visitor): Promise<string> {
	try {
		const response = await fetch(new URL(route, origin), { headers: visitorHeaders(origin, visitor), redirect: 'manual' });
		return pageKey(origin, route, response.status, await response.text(), visitorKey(visitor));
	} catch (error) {
		return `unreachable-${createHash('sha256').update(String(error) + randomUUID()).digest('hex').slice(0, 8)}`;
	}
}

/** The convert options the orchestration reads, and why none changes a recording beyond what its key holds. */
export const OPTIONS_READ: Readonly<Record<string, string>> = {
	app: "the app's folder: each file the orchestration reads from it is keyed by its bytes",
	old: "the old site's origin: in every page key",
	visitor: "who the old site is visited as: in every page key (visitorKey: the role, not its session, and the headers, cookies and user agent given)",
	only: "which routes are recorded, not what a route's recordings hold",
	source: "which routes the platforms kind records (those whose code reads the visitor's platform), not what a route's recordings hold",
	reveal: 'whether controls are used at all: a recording it turns off is not read',
	concurrency: 'how many pages are recorded at once',
	recordKeys: 'the page keys themselves',
	captureOnly: 'whether convert stops once the recordings are made',
	log: 'where progress lines go',
};

/** App files the orchestration reads that no key holds, and why. */
export const UNKEYED_INPUTS: Readonly<Record<string, string>> = {
	'.migrate/inventory.json': "which routes are recorded: each route's recordings are keyed by its own page and what its recorders are handed",
	// It carries the time plan ran, so keying its bytes recorded everything again after every re-plan.
	'.migrate/usage.json': 'whether the TanStack table and form-library recorders run at all: a recording it turns on is made then, and one it turns off is not read',
	'.migrate/prefetch.json': "convert's own output: the last convert's prefetch facts, read back for the router's prefetch setting, never handed to a recorder",
};

/** Module state a recorder reads that code outside it sets, and the key part that holds what is set. */
export const MODULE_STATE: Readonly<Record<string, string>> = {};

/** A declaration in the closures of at least this share of the kinds is a shared helper (`KindVersion.helpers`). */
export const SHARED_SHARE = 0.75;

export interface KindVersion {
	readonly version: string;
	/**
	 * The version without the shared helpers' code (declarations at least SHARED_SHARE of the kinds run: opening a page,
	 * freezing it). Two versions with one core differ in shared helpers alone: a recording of one may be carried to the
	 * other once a sample re-recorded under the new one converts the same (pipeline.ts carry).
	 */
	readonly core: string;
	/** The shared helpers it runs (`path name`), each one's hash, and a hash of all their code. */
	readonly helpers: readonly string[];
	readonly helperHashes: Readonly<Record<string, string>>;
	readonly helpersVersion: string;
	/** Every file one of its recorders or the orchestration can run code of. */
	readonly files: readonly string[];
	/** Each declaration and orchestration statement its version holds (`path:offset name`). */
	readonly units: readonly string[];
	/** Environment variables its code reads. */
	readonly env: readonly string[];
	/** Mutable top-level bindings its code reads (`path name`). */
	readonly state: readonly string[];
	/** What could not be attributed: the version is then new on every call, and nothing recorded under it is read back. */
	readonly problems: readonly string[];
}

/** What every kind's version is made of: the facts read from index.ts, and the declaration closure each kind's code has. */
export async function recordingVersions(app?: string, facts: RecordingFacts = recordingFacts()): Promise<Record<string, KindVersion>> {
	const shared: string[] = [...facts.problems];
	for (const o of facts.options) if (!(o in OPTIONS_READ)) shared.push(`convert's recording reads options.${o}, which no key holds: key it or say why it changes no recording (OPTIONS_READ)`);
	const inputs = facts.inputs.filter((p) => !(p === STORE || p.startsWith(`${STORE}/`)) && !(p in UNKEYED_INPUTS));
	for (const p of inputs) if (p.includes('*')) shared.push(`convert's recording reads ${p}, files under a computed path no key can name`);
	// Without the old site's id nothing says its build and fixtures are the ones recorded: nothing is read back.
	const original = process.env.MIGRATE_ORIGINAL_ID;
	if (!original) shared.push('MIGRATE_ORIGINAL_ID names no old site: recordings are made again on every run');
	const inputParts: [string, string | Uint8Array][] = [];
	for (const p of inputs) inputParts.push([`input ${p}`, app ? await readFile(join(app, p)).catch(() => '\0absent') : '\0no app']);
	const kinds = [...facts.kinds].sort(([a], [b]) => (a < b ? -1 : 1));
	// One at a time, each file read once for all of them and kept only as what a closure needs of it (twelve closures at once,
	// each parsing its whole graph and keeping the trees, held 700 MB of syntax trees; one after another they parsed 14.5 MB of source for 1.7 MB).
	const parsed: ParsedFiles = new Map();
	const closures: DeclarationClosure[] = [];
	// A declaration that runs code at load but that the kind's code never reads is apart from its key: what it can change is
	// module state, and a kind that reads state such code sets holds it after all (below).
	const closureOf = (k: { readonly entries: readonly RecorderEntry[]; readonly names: readonly string[] }, apart = true) => declarationClosure([...k.entries.map((e) => ({ file: e.file, names: [e.name] })), { file: INDEX, names: [...k.names] }], parsed, apart ? { unreadLoads: 'apart' } : {});
	for (const [, k] of kinds) closures.push(await closureOf(k));
	// All code that runs while recordings are made: every kind's, and all of convert's orchestration with all it reaches. Module
	// state a kind's code reads that any of it sets, outside that kind's own code, is no part of the kind's key (MODULE_STATE).
	const whole = facts.orchestration ? await declarationClosure([{ file: INDEX, names: [...facts.orchestration.names] }], parsed) : undefined;
	const projectFiles = new Set([INDEX, ...closures.flatMap((c) => c.statements.map((st) => st.file)), ...(whole?.statements.map((st) => st.file) ?? [])]);
	const project = new ClosureProject(projectFiles);
	const spansOf = kinds.map(([, k], i): Span[] => [...(closures[i]?.statements ?? []), ...k.statements.map((st) => ({ file: INDEX, ...st }))]);
	const recording = new SpanIndex([...spansOf.flat(), ...(whole?.statements ?? []), ...(facts.orchestration?.statements ?? []).map((st) => ({ file: INDEX, ...st }))]);
	// A kind whose code reads module state a statement of convert's setup sets holds that statement too, with what it reaches.
	const setupClosures = new Map<number, Promise<DeclarationClosure>>();
	const setupSpans = async (j: number): Promise<Span[]> => {
		const s = facts.orchestration?.setup[j];
		if (!s) return [];
		let c = setupClosures.get(j);
		if (!c) setupClosures.set(j, (c = declarationClosure([{ file: INDEX, names: [...s.names] }], parsed)));
		return [...(await c).statements, ...s.statements.map((st) => ({ file: INDEX, ...st }))];
	};
	const out: Record<string, KindVersion> = {};
	const made: { kind: string; k: (typeof kinds)[number][1]; closure: DeclarationClosure; found: ReturnType<ClosureProject['reads']>; problems: string[] }[] = [];
	for (const [i, [kind, k0]] of kinds.entries()) {
		let k = k0;
		let closure = closures[i];
		let spans = spansOf[i];
		if (!closure || !spans) continue;
		let found = project.reads(new SpanIndex(spans), recording);
		const unset = [...found.state].filter((st) => !(st in MODULE_STATE));
		if (unset.length && facts.orchestration) {
			const sites = unset.flatMap((st) => project.changeSites(st));
			const held: { start: number; end: number }[] = [];
			const names = new Set(k.names);
			for (const [j, s] of facts.orchestration.setup.entries()) {
				const index = new SpanIndex(await setupSpans(j));
				if (!sites.some((site) => index.holds(site.file, site.node))) continue;
				held.push(...s.statements);
				for (const name of s.names) names.add(name);
			}
			const reread = async (apart: boolean) => {
				closure = await closureOf(k, apart);
				spans = [...closure.statements, ...k.statements.map((st) => ({ file: INDEX, ...st }))];
				// Every file the first analysis held, and any this closure adds: a change made from another kind's file is seen.
				const files = new Set([...projectFiles, ...spans.map((st) => st.file)]);
				found = (files.size === projectFiles.size ? project : new ClosureProject(files)).reads(new SpanIndex(spans), recording);
			};
			if (held.length) {
				const statements = outermost([...k.statements, ...held]);
				k = { ...k, statements, names: [...names].sort() };
				await reread(true);
			}
			// Still state set outside its code: the load-time declarations too, as every one was before.
			if ([...found.state].some((st) => !(st in MODULE_STATE))) await reread(false);
		}
		const problems = [...shared, ...closure.unresolved, ...found.problems];
		for (const st of found.state) if (!(st in MODULE_STATE)) problems.push(`the ${kind} recording reads ${st}, which another kind's recording changes: key what it is set to, then list it in MODULE_STATE`);
		made.push({ kind, k, closure, found, problems });
	}
	// Shared helpers: declarations nearly every kind's recorders run (opening and freezing a page, the visitor's environment).
	const identity = (st: { readonly file: string; readonly name: string }) => `${relative(ROOT, st.file)} ${st.name}`;
	// A declaration by its file and name; a whole file, a data folder or a package by its part's name.
	const idsOf = (closure: DeclarationClosure): string[] => {
		let unit = 0;
		return closure.parts.map(([name]) => (name.startsWith('unit ') ? identity(closure.statements[unit++]!) : name));
	};
	const holders = new Map<string, number>();
	for (const { closure } of made) for (const id of new Set(idsOf(closure))) holders.set(id, (holders.get(id) ?? 0) + 1);
	const sharedUnits = new Set([...holders].filter(([, n]) => made.length > 1 && n >= Math.ceil(made.length * SHARED_SHARE)).map(([id]) => id));
	for (const { kind, k, closure, found, problems } of made) {
		const hash = createHash('sha256');
		// The same parts without the shared helpers' code: a kind whose core is unchanged changed in shared helpers alone.
		const core = createHash('sha256');
		const helpers = createHash('sha256');
		const part = (name: string, value: string | Uint8Array, into: 'core' | 'helpers' = 'core') => {
			const bytes = typeof value === 'string' ? Buffer.from(value) : value;
			hash.update(`${name}\0${bytes.length}\0`).update(bytes);
			(into === 'core' ? core : helpers).update(`${name}\0${bytes.length}\0`).update(bytes);
		};
		part('format', VERSION_FORMAT);
		part('kind', kind);
		const helperNames: string[] = [];
		const helperHash = new Map<string, ReturnType<typeof createHash>>();
		const ids = idsOf(closure);
		for (const [i, [name, value]] of closure.parts.entries()) {
			const id = ids[i]!;
			const isShared = sharedUnits.has(id);
			if (isShared) {
				helperNames.push(id);
				const h = helperHash.get(id) ?? createHash('sha256');
				helperHash.set(id, h.update(typeof value === 'string' ? Buffer.from(value) : value));
			}
			part(name, value, isShared ? 'helpers' : 'core');
		}
		const helperHashes = Object.fromEntries([...helperHash].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, h]) => [id, h.digest('base64url').slice(0, 16)]));
		for (const st of k.statements) part('orchestration', facts.source.slice(st.start, st.end));
		for (const name of [...found.env].sort()) part(`env ${name}`, process.env[name] ?? '\0unset');
		for (const [name, value] of inputParts) part(name, value);
		part('original', original ?? '');
		if (problems.length) part('problems', `${problems.join('\n')}\n${randomUUID()}`);
		const files = [...new Set([...closure.statements.map((st) => relative(ROOT, st.file)), ...closure.files.map((f) => relative(ROOT, f))])].sort();
		const units = [...closure.units, ...k.statements.map((st) => `${relative(ROOT, INDEX)}:${st.start} (orchestration)`)].sort();
		out[kind] = { version: hash.digest('base64url').slice(0, 32), core: core.digest('base64url').slice(0, 32), helpers: [...new Set(helperNames)].sort(), helperHashes, helpersVersion: helpers.digest('base64url').slice(0, 32), files, units, env: [...found.env].sort(), state: [...found.state].sort(), problems: [...new Set(problems)].sort() };
	}
	parsed.clear();
	return out;
}

/** The spans not inside another, by start. */
function outermost<T extends { readonly start: number; readonly end: number }>(spans: readonly T[]): T[] {
	const out: T[] = [];
	for (const s of [...spans].sort((a, b) => a.start - b.start || b.end - a.end)) if (!out.some((o) => s.start >= o.start && s.end <= o.end)) out.push(s);
	return out;
}

/** Each kind's recorder version. */
export async function recorderVersions(app?: string): Promise<Record<string, string>> {
	return Object.fromEntries(Object.entries(await recordingVersions(app)).map(([kind, v]) => [kind, v.version]));
}

/** Data handed to a recorder, as bytes of one canonical form: a function handed at the top must be one of `handles` (a log, a limit) and counts only by its place. */
export function givenDigest(given: readonly unknown[], handles: ReadonlySet<unknown> = new Set()): string {
	const hash = createHash('sha256');
	const seen = new Set<object>();
	const put = (value: unknown, path: string): void => {
		if (value === undefined) return void hash.update('u;');
		if (value === null) return void hash.update('n;');
		switch (typeof value) {
			case 'string':
				return void hash.update(`s${Buffer.byteLength(value)}:`).update(value);
			case 'number':
			case 'boolean':
			case 'bigint':
				return void hash.update(`${(typeof value)[0]}${Object.is(value, -0) ? '-0' : String(value)};`);
			case 'function':
				throw new Error(`a recorder is handed a function inside ${path}: what it does is no part of the recording's key`);
			case 'symbol':
				throw new Error(`a recorder is handed a symbol at ${path}`);
		}
		const obj = value as object;
		if (seen.has(obj)) throw new Error(`a recorder is handed a cycle at ${path}`);
		seen.add(obj);
		if (Array.isArray(obj)) {
			hash.update(`[${obj.length};`);
			for (let i = 0; i < obj.length; i++) if (i in obj) put(obj[i], `${path}[${i}]`);
			else hash.update('h;');
		} else if (obj instanceof Map) {
			hash.update(`M${obj.size};`);
			for (const [k, v] of [...obj].sort(([a], [b]) => (String(a) < String(b) ? -1 : 1))) (put(k, `${path} key`), put(v, `${path}.get(${String(k)})`));
		} else if (obj instanceof Set) {
			hash.update(`S${obj.size};`);
			for (const v of [...obj].sort()) put(v, `${path} member`);
		} else {
			const proto = Object.getPrototypeOf(obj);
			if (proto !== Object.prototype && proto !== null) throw new Error(`a recorder is handed a ${proto?.constructor?.name ?? 'class'} instance at ${path}: hand it plain data`);
			const keys = Object.keys(obj).sort();
			hash.update(`{${keys.length};`);
			for (const k of keys) (hash.update(`k${Buffer.byteLength(k)}:`).update(k), put((obj as Record<string, unknown>)[k], `${path}.${k}`));
		}
		seen.delete(obj);
	};
	given.forEach((v, i) => {
		if (typeof v !== 'function') return put(v, `argument ${i + 1}`);
		if (!handles.has(v)) throw new Error(`a recorder is handed a function at argument ${i + 1} that is none of convert's handles: what it does is no part of the recording's key`);
		hash.update('f;');
	});
	return hash.digest('base64url');
}

/** The directory key of one recording: its kind and that kind's version, the route's page key, and the data handed to the recorder. */
export function recordDirKey(versions: Readonly<Record<string, string>>, kind: string, page: string, given: readonly unknown[], handles?: ReadonlySet<unknown>): string {
	const version = versions[kind];
	if (version === undefined) throw new Error(`no recorder version for the recording kind ${kind}`);
	return createHash('sha256').update(`${kind}\0${version}\0${page}\0${givenDigest(given, handles)}`).digest('base64url');
}

export const FORMAT = 'format.json';
export const VISITS = 'visits';
export const visitFile = (route: string) => `${createHash('sha256').update(route).digest('hex').slice(0, 16)}.json`;

/** One version of a kind's recordings of a route: the recorder version and the directories they went into. */
export interface KindEntry {
	readonly version: string;
	readonly dirs: readonly string[];
	/** The version's core (`KindVersion.core`): what tells a change of shared helpers alone. */
	readonly core?: string;
	/**
	 * Carried, not re-observed: recordings made at `from`, a version whose core is this one's, held at this version because a
	 * sample re-recorded under it converted the same (pipeline.ts carry). `helpers` names the shared helpers' change.
	 */
	readonly carried?: Carried;
}

export interface Carried {
	readonly from: string;
	readonly helpers: string;
}

/** The recordings a run carries, written into the store by the pipeline before convert: route, kind, what it carries from. */
export const CARRY = 'carry.json';
export interface CarryPlan {
	/** The versions it carries to: an entry applies only to the run whose kind is at that version. */
	readonly versions: Readonly<Record<string, string>>;
	readonly routes: Readonly<Record<string, Readonly<Record<string, Carried>>>>;
}

/**
 * A route's recordings: the page key, per kind the version its last recording was made at and its directories, and per kind
 * the versions recorded before (`earlier`, newest first, up to KEPT_VERSIONS with the one in `kinds`), whose recordings stay
 * in the store for code that still runs them (another branch, a revert).
 */
export interface Visit {
	readonly route: string;
	readonly page: string;
	readonly kinds: Readonly<Record<string, KindEntry>>;
	readonly earlier?: Readonly<Record<string, readonly KindEntry[]>>;
}

/** Every version a visit holds of a kind, the one in `kinds` first. */
export const kindEntries = (visit: Visit | undefined, kind: string): KindEntry[] => {
	const latest = visit?.kinds[kind];
	return [...(latest ? [latest] : []), ...(visit?.earlier?.[kind] ?? [])];
};

/** The directories a visit holds of a kind at `version`, or undefined when it holds none at that version. */
export const dirsAt = (visit: Visit | undefined, kind: string, version: string | undefined): readonly string[] | undefined => (version === undefined ? undefined : kindEntries(visit, kind).find((e) => e.version === version)?.dirs);

/** Folders of the store that hold no recording: kept when a store of another format is emptied. */
const NOT_RECORDINGS = new Set(['costs', 'prerender', 'helpers']);

/** Whether a store was written in this format; a store of another is emptied of every recording (and its visits) when opened. */
export async function storeFormat(root: string): Promise<boolean> {
	return readFile(join(root, FORMAT), 'utf8').then((t) => (JSON.parse(t) as { version?: number }).version === RECORDING_VERSION, () => false);
}

export async function readVisits(root: string): Promise<Visit[]> {
	if (!(await storeFormat(root))) return [];
	const out: Visit[] = [];
	for (const name of (await readdir(join(root, VISITS)).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).sort()) {
		const visit = await readFile(join(root, VISITS, name), 'utf8').then((t) => JSON.parse(t) as Visit, () => undefined);
		if (typeof visit?.route === 'string' && typeof visit.page === 'string' && visit.kinds && typeof visit.kinds === 'object') out.push(visit);
	}
	return out;
}

export interface Staged {
	readonly dir: string;
	readonly commit: () => Promise<void>;
	readonly abandon: () => Promise<void>;
}

/** The recording directories under `<root>/<kind>/<key>`, and each route's visit (`visits/`). */
export class RecordDirs {
	private readonly root: string;
	private readonly versions: Readonly<Record<string, string>>;
	private readonly cores: Readonly<Record<string, string>>;
	/** Per route and kind, what it is carried from: the pipeline's carry plan, and what the last visits carried at this version. */
	private readonly carry = new Map<string, Map<string, Carried>>();
	private readonly visits = new Map<string, { page: string; kinds: Map<string, Set<string>>; carried: Map<string, Carried> }>();

	private constructor(root: string, versions: Readonly<Record<string, string>>, cores: Readonly<Record<string, string>>) {
		this.root = root;
		this.versions = versions;
		this.cores = cores;
	}

	static async open(root: string, versions: Readonly<Record<string, string>>, cores: Readonly<Record<string, string>> = {}): Promise<RecordDirs> {
		if (!(await storeFormat(root))) {
			for (const entry of await readdir(root, { withFileTypes: true }).catch(() => [])) if ((entry.isDirectory() && !NOT_RECORDINGS.has(entry.name)) || entry.name === 'sources.json') await rm(join(root, entry.name), { recursive: true, force: true });
			await mkdir(root, { recursive: true });
			await writeFile(join(root, FORMAT), JSON.stringify({ version: RECORDING_VERSION }));
		}
		const dirs = new RecordDirs(root, versions, cores);
		const set = (route: string, kind: string, c: Carried) => {
			const m = dirs.carry.get(route) ?? new Map<string, Carried>();
			dirs.carry.set(route, m.set(kind, c));
		};
		for (const visit of await readVisits(root)) for (const [kind, e] of Object.entries(visit.kinds)) if (e.carried && e.version === versions[kind] && e.core === cores[kind]) set(visit.route, kind, e.carried);
		const plan = await readFile(join(root, CARRY), 'utf8').then((text) => JSON.parse(text) as CarryPlan, () => undefined);
		for (const [route, kinds] of Object.entries(plan?.routes ?? {})) for (const [kind, c] of Object.entries(kinds)) if (plan?.versions[kind] === versions[kind]) set(route, kind, c);
		return dirs;
	}

	/**
	 * Where a recorder of `kind` writes a route's recording, given the route's page key and what the recorder is handed: the
	 * kept directory, or a new one beside it that `commit` makes the kept one once the recorder succeeded. Only a committed
	 * directory is named in the route's visit.
	 */
	async stage(route: string, page: string, kind: string, given: readonly unknown[], handles?: ReadonlySet<unknown>): Promise<Staged> {
		const note = (key: string, carried?: Carried) => {
			let visit = this.visits.get(route);
			if (visit?.page !== page) this.visits.set(route, (visit = { page, kinds: new Map(), carried: new Map() }));
			const dirs = visit.kinds.get(kind) ?? new Set<string>();
			visit.kinds.set(kind, dirs.add(key));
			if (carried) visit.carried.set(kind, carried);
			else visit.carried.delete(kind);
		};
		// A carried recording is read where it was made, under the version it is carried from; one never made there is recorded now.
		const carried = this.carry.get(route)?.get(kind);
		if (carried) {
			const from = recordDirKey({ [kind]: carried.from }, kind, page, given, handles);
			if (existsSync(join(this.root, kind, from))) return { dir: join(this.root, kind, from), commit: async () => note(from, carried), abandon: async () => {} };
		}
		const key = recordDirKey(this.versions, kind, page, given, handles);
		const kept = join(this.root, kind, key);
		if (existsSync(kept)) return { dir: kept, commit: async () => note(key), abandon: async () => {} };
		const staged = `${kept}.staging-${randomUUID().slice(0, 8)}`;
		await mkdir(staged, { recursive: true });
		return {
			dir: staged,
			commit: async () => {
				// Another recorder of the same key may have committed first: its files stay, this one's join them.
				if (existsSync(kept)) {
					for (const name of await readdir(staged)) await rename(join(staged, name), join(kept, name));
					await rm(staged, { recursive: true, force: true });
				} else await rename(staged, kept);
				note(key);
			},
			abandon: () => rm(staged, { recursive: true, force: true }),
		};
	}

	/** Writes each route's visit: the directories each kind recorded this run used, and from its last visit of the same page every version of each kind it held, up to KEPT_VERSIONS a kind. */
	async save(): Promise<void> {
		await mkdir(join(this.root, VISITS), { recursive: true });
		for (const [route, { page, kinds, carried }] of this.visits) {
			const file = join(this.root, VISITS, visitFile(route));
			const last = await readFile(file, 'utf8').then((t) => JSON.parse(t) as Visit, () => undefined);
			const same = last?.page === page ? last : undefined;
			// In `kinds`: each kind this run recorded, and each it did not that the last visit holds at its current version.
			const merged: Record<string, KindEntry> = {};
			for (const kind of Object.keys(same?.kinds ?? {})) {
				const at = kindEntries(same, kind).find((e) => e.version === this.versions[kind]);
				if (at) merged[kind] = { ...at, dirs: [...at.dirs] };
			}
			for (const [kind, dirs] of kinds) {
				const version = this.versions[kind];
				const core = this.cores[kind];
				const c = carried.get(kind);
				if (version !== undefined) merged[kind] = { version, dirs: [...dirs].sort(), ...(core ? { core } : {}), ...(c ? { carried: c } : {}) };
			}
			// Beside them, every other version the last visit held of each kind, newest first.
			const earlier: Record<string, KindEntry[]> = {};
			for (const kind of new Set([...Object.keys(same?.kinds ?? {}), ...Object.keys(same?.earlier ?? {})])) {
				const rest = kindEntries(same, kind).filter((e) => e.version !== merged[kind]?.version).slice(0, merged[kind] ? KEPT_VERSIONS - 1 : KEPT_VERSIONS);
				if (rest.length) earlier[kind] = rest;
			}
			const sorted = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
			const visit: Visit = { route, page, kinds: sorted(merged), ...(Object.keys(earlier).length ? { earlier: sorted(earlier) } : {}) };
			await writeFile(file, JSON.stringify(visit));
		}
	}
}
