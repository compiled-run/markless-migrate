// A dataset on disk, as a producer shard writes it and a check reads it:
//   manifest.json          the commit point, written last (dataset.ts Manifest)
//   part-<shard>.json      what one producer shard wrote: rows per table and the buckets it owns
//   <table>-<bb>.ndjson    one JSON line per row of the bucket's routes; <table>.ndjson for a site-wide table
//   blobs-<bb>/<sha256>    the bucket's screenshots, HTML and bodies, once each; blobs-site/ for site-wide tables
import { createHash, type Hash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { appendFile, constants, copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decode, encode, spill, type Json } from '../codec.ts';
import { DirBlobs } from '../store.ts';
import { bucketOf, conditionsId, DATASET_VERSION, groupInputs, GROUPS, SITE_TABLES, TABLES, type Conditions, type Manifest, type Provenance, type RouteEntry, type RowLine, type Table, type TableManifest } from './dataset.ts';
import { choose } from './compose.ts';

export interface ProducerVersion {
	readonly version: number;
	readonly closure: string;
}

export type ProducerVersions = Readonly<Record<Table, ProducerVersion>>;

const pad = (b: number) => String(b).padStart(2, '0');
export const tableFile = (table: Table, bucket?: number) => (bucket === undefined ? `${table}.ndjson` : `${table}-${pad(bucket)}.ndjson`);
export const blobsDir = (bucket?: number) => (bucket === undefined ? 'blobs-site' : `blobs-${pad(bucket)}`);

/** A route's rows of one table digested as written: the lines in order, each with its newline. */
export const rowsDigest = (lines: Iterable<string>): string => {
	const hash = createHash('sha256');
	for (const line of lines) hash.update(`${line}\n`);
	return hash.digest('base64url').slice(0, 22);
};

/** What one producer shard wrote, and the dataset it wrote it for. */
export interface Part {
	readonly shard: string;
	readonly meta: DatasetMeta;
	readonly rows: Readonly<Partial<Record<Table, number>>>;
	readonly buckets: Readonly<Partial<Record<Table, readonly number[]>>>;
	/** Routes the producer finished (DatasetWriter.finish), so these are whole. */
	readonly routes: readonly string[];
	/** What each finished route holds. */
	readonly produced: Readonly<Record<string, RouteEntry>>;
}

/** What a route's group was produced from, when its inputs are not this production's own rows: rows of a recording. */
export interface FinishOptions {
	/** The digest of an input table's rows of the route in the recording the producer read it from. */
	readonly upstream?: (table: Table, route: string) => string | undefined;
	/** ownersDigest of the layout owners the route was explored under. */
	readonly owners?: string;
}

export interface DatasetMeta {
	readonly site: string;
	readonly originalId: string;
	readonly conditions: Conditions;
	readonly versions: ProducerVersions;
	/** Every route of the dataset, in site order. */
	readonly routes: readonly string[];
}

/** Writes one producer shard's rows into `dir`, each row encoded as it is added and appended in the order added. */
export class DatasetWriter {
	readonly #dir: string;
	readonly #prov: (table: Table) => Provenance;
	readonly #shard: string;
	readonly #blobs = new Map<string, DirBlobs>();
	readonly #rows: Partial<Record<Table, number>> = {};
	readonly #buckets: Partial<Record<Table, Set<number>>> = {};
	readonly #produced = new Map<string, RouteEntry>();
	/** Each route's rows of each table as added, hashed in order: `${table}\0${route}`. */
	readonly #hashes = new Map<string, Hash>();
	readonly #added = new Map<string, Set<Table>>();
	#queue: Promise<void> = Promise.resolve();
	readonly #ready: Promise<void>;
	readonly #meta: DatasetMeta;
	constructor(dir: string, meta: DatasetMeta & { readonly runner: string; readonly shard?: string }) {
		this.#dir = dir;
		this.#meta = { site: meta.site, originalId: meta.originalId, conditions: meta.conditions, versions: meta.versions, routes: meta.routes };
		this.#shard = meta.shard ?? '0';
		const conditions = conditionsId(meta.conditions);
		const at = new Date().toISOString();
		this.#prov = (table) => ({ originalId: meta.originalId, producerVersion: meta.versions[table].version, conditions, runner: meta.runner, at });
		this.#ready = mkdir(dir, { recursive: true }).then(() => {});
	}
	#blobsOf(bucket: number | undefined): DirBlobs {
		const name = blobsDir(bucket);
		let blobs = this.#blobs.get(name);
		if (!blobs) this.#blobs.set(name, (blobs = new DirBlobs(join(this.#dir, name), this.#ready.then(async () => void (await mkdir(join(this.#dir, name), { recursive: true }))))));
		return blobs;
	}
	add(table: Table, key: string, route: string | undefined, value: unknown): Promise<void> {
		const site = SITE_TABLES.has(table);
		if (!site && route === undefined) throw new Error(`a ${table} row needs its route`);
		const bucket = site ? undefined : bucketOf(route!);
		const blobs = this.#blobsOf(bucket);
		const line: RowLine = { key, ...(route !== undefined ? { route } : {}), prov: this.#prov(table), value: spill(encode(value, blobs), blobs) };
		const text = `${JSON.stringify(line)}\n`;
		this.#rows[table] = (this.#rows[table] ?? 0) + 1;
		if (bucket !== undefined) (this.#buckets[table] ??= new Set()).add(bucket);
		if (!site) {
			if (this.#produced.has(route!)) throw new Error(`a ${table} row of ${route} added after the route was finished`);
			const at = `${table}\u0000${route}`;
			(this.#hashes.get(at) ?? this.#hashes.set(at, createHash('sha256')).get(at)!).update(text);
			(this.#added.get(route!) ?? this.#added.set(route!, new Set()).get(route!)!).add(table);
		}
		const done = this.#queue.then(async () => {
			await this.#ready;
			await blobs.flush();
			await appendFile(join(this.#dir, tableFile(table, bucket)), text);
		});
		this.#queue = done.catch(() => {});
		return done;
	}
	/**
	 * Marks the route whole for `tables` (whole groups; a table with no rows of the route holds none): each is digested as
	 * written, and each group's inputs are named by the digests of the rows it was produced from, this production's own or the
	 * recording's (`upstream`). A row of a table not named here refuses the finish.
	 */
	finish(route: string, tables: Iterable<Table>, options: FinishOptions = {}): RouteEntry {
		if (this.#produced.has(route)) throw new Error(`${route} was finished twice`);
		const held = new Set([...tables].filter((t) => !SITE_TABLES.has(t)));
		const stray = [...(this.#added.get(route) ?? [])].filter((t) => !held.has(t));
		if (stray.length) throw new Error(`${route}: rows of ${stray.join(', ')} were added but the route is not finished with them`);
		const broken = GROUPS.find((g) => g.some((t) => held.has(t)) && !g.every((t) => held.has(t)));
		if (broken) throw new Error(`${route}: ${broken.join(', ')} are produced together, not some of them`);
		const rows: Partial<Record<Table, string>> = {};
		for (const t of held) {
			const at = `${t}\u0000${route}`;
			const hash = this.#hashes.get(at);
			rows[t] = hash ? hash.digest('base64url').slice(0, 22) : rowsDigest([]);
			this.#hashes.delete(at);
		}
		const inputs: Partial<Record<Table, Record<string, string>>> = {};
		for (const group of GROUPS) {
			if (!held.has(group[0]!)) continue;
			const named: Record<string, string> = {};
			for (const input of groupInputs(group)) {
				const d = rows[input] ?? options.upstream?.(input, route);
				if (d !== undefined) named[input] = d;
			}
			if (group.includes('journeys') && options.owners !== undefined) named.owners = options.owners;
			if (Object.keys(named).length) inputs[group[0]!] = named;
		}
		const entry: RouteEntry = { rows, inputs };
		this.#produced.set(route, entry);
		this.#added.delete(route);
		return entry;
	}
	async close(): Promise<Part> {
		await this.#queue;
		for (const blobs of this.#blobs.values()) await blobs.flush();
		const unfinished = [...this.#added.keys()];
		if (unfinished.length) throw new Error(`${unfinished.length} route(s) have rows but were never finished, for example ${unfinished.slice(0, 3).join(', ')}`);
		const part: Part = { shard: this.#shard, meta: this.#meta, rows: { ...this.#rows }, buckets: Object.fromEntries(Object.entries(this.#buckets).map(([t, s]) => [t, [...s!].sort((a, b) => a - b)])), routes: [...this.#produced.keys()], produced: Object.fromEntries(this.#produced) };
		await writeFile(join(this.#dir, `part-${this.#shard}.json`), `${JSON.stringify(part)}\n`);
		return part;
	}
}

/**
 * Puts producer parts, each in a folder of its own, into `dir`: every part file once, every table file's rows appended in the
 * folders' order, every blob once (a blob is named by its content). Slices of one bucket write the same table files, so their
 * folders cannot simply be laid over one another.
 */
export async function mergeParts(dir: string, from: readonly string[], options: { readonly move?: boolean } = {}): Promise<void> {
	await mkdir(dir, { recursive: true });
	// Moved, a part's files are not held twice on disk: a site's parts can be most of a runner's disk.
	const place = async (path: string, to: string): Promise<void> => {
		if (!options.move) return copyFile(path, to, constants.COPYFILE_EXCL);
		if (await stat(to).then(() => true, () => false)) throw Object.assign(new Error(`${to} exists`), { code: 'EEXIST' });
		await rename(path, to).catch(async (error: NodeJS.ErrnoException) => {
			if (error.code !== 'EXDEV') throw error;
			await copyFile(path, to, constants.COPYFILE_EXCL);
			await rm(path);
		});
	};
	for (const source of [...from].sort()) {
		for (const entry of (await readdir(source, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
			const path = join(source, entry.name);
			if (entry.isDirectory()) {
				await mkdir(join(dir, entry.name), { recursive: true });
				// A blob is named by its content: one already there is the same, and a moved part drops its copy.
				for (const blob of await readdir(path)) await place(join(path, blob), join(dir, entry.name, blob)).catch(async (error: NodeJS.ErrnoException) => {
					if (error.code !== 'EEXIST') throw error;
					if (options.move) await rm(join(path, blob));
				});
			} else if (entry.name.endsWith('.ndjson')) {
				await appendFile(join(dir, entry.name), await readFile(path));
				if (options.move) await rm(path);
			} else if (entry.name.startsWith('part-')) await place(path, join(dir, entry.name)).catch((error: NodeJS.ErrnoException) => {
				throw error.code === 'EEXIST' ? new Error(`${entry.name} is in two of the folders put together`) : error;
			});
			else throw new Error(`${path} is not a producer's file`);
		}
	}
}

/**
 * Writes the manifest over every shard's part in `dir`: the dataset is readable from here on. With `partial`, the manifest names
 * only the routes the parts hold, and a check observes the others live and lists them for a later production (a dataset of those
 * routes, read with this one); without it, a route not produced refuses the commit.
 */
export async function commitDataset(dir: string, options: { readonly partial?: boolean } = {}): Promise<Manifest> {
	const parts: Part[] = [];
	for (const f of (await readdir(dir)).filter((f) => /^part-.+\.json$/.test(f)).sort()) parts.push(JSON.parse(await readFile(join(dir, f), 'utf8')) as Part);
	if (!parts.length) throw new Error(`${dir} holds no producer part: nothing was produced`);
	const meta = parts[0]!.meta;
	const other = parts.find((p) => JSON.stringify(p.meta) !== JSON.stringify(meta));
	if (other) throw new Error(`shard ${other.shard} produced for another dataset than shard ${parts[0]!.shard} (another original, conditions, producer versions or route list)`);
	const twice = parts.flatMap((p, i) => p.routes.filter((r) => parts.some((q, j) => j < i && q.routes.includes(r))));
	if (twice.length) throw new Error(`${twice.length} route(s) were produced by two shards, for example ${twice.slice(0, 3).join(', ')}: the dataset is not committed`);
	const produced = new Set(parts.flatMap((p) => p.routes));
	const missing = meta.routes.filter((r) => !produced.has(r));
	if (missing.length && !options.partial) throw new Error(`${missing.length} route(s) were not produced, for example ${missing.slice(0, 3).join(', ')}: the dataset is not committed`);
	const entries = Object.assign({}, ...parts.map((p) => p.produced)) as Record<string, RouteEntry>;
	// The tables some route holds, and the site-wide ones a shard wrote: a table production holds only those it produced.
	const held = TABLES.filter((t) => (SITE_TABLES.has(t) ? parts.some((p) => p.rows[t]) : Object.values(entries).some((e) => e.rows[t] !== undefined)));
	const tables = Object.fromEntries(
		held.map((t): [Table, TableManifest] => [t, { producerVersion: meta.versions[t].version, closure: meta.versions[t].closure, rows: parts.reduce((n, p) => n + (p.rows[t] ?? 0), 0), buckets: [...new Set(parts.flatMap((p) => p.buckets[t] ?? []))].sort((a, b) => a - b) }]),
	) as Partial<Record<Table, TableManifest>>;
	const routes = meta.routes.filter((r) => produced.has(r));
	const manifest: Manifest = { v: DATASET_VERSION, site: meta.site, originalId: meta.originalId, conditionsId: conditionsId(meta.conditions), conditions: meta.conditions, tables, routes, produced: Object.fromEntries(routes.map((r) => [r, entries[r]!])), producedAt: new Date().toISOString() };
	await writeFile(join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, '\t')}\n`);
	return manifest;
}

/** A row read back: its key, route and decoded value. */
export interface Row<T = unknown> {
	readonly key: string;
	readonly route?: string;
	readonly prov: Provenance;
	readonly value: T;
}

/** What a reader expects of a dataset: a check names the original, the conditions and the producer versions it reads. */
export interface Expect {
	readonly originalId?: string;
	/** Left out, the check compares the conditions itself once it knows them. */
	readonly conditions?: Conditions;
	readonly versions: ProducerVersions;
	readonly tables: readonly Table[];
}

/** A committed dataset, its bucket files read when a route of theirs is first asked for. */
export class Dataset {
	readonly dir: string;
	readonly manifest: Manifest;
	readonly #loaded = new Map<string, Map<string, Row[]>>();
	readonly #lines = new Map<string, Map<string, string[]>>();
	readonly #held = new Map<string, ReadonlySet<Table>>();
	readonly #versions: ProducerVersions;
	private constructor(dir: string, manifest: Manifest, versions: ProducerVersions) {
		this.dir = dir;
		this.manifest = manifest;
		this.#versions = versions;
	}

	/** Opens the dataset in `dir`, refusing one of another original, other conditions or other producer versions than expected. */
	static async open(dir: string, expect: Expect): Promise<Dataset> {
		const path = join(dir, 'manifest.json');
		if (!existsSync(path)) throw new Error(`${dir} holds no committed dataset (no manifest.json)`);
		const manifest = JSON.parse(await readFile(path, 'utf8')) as Manifest;
		if (manifest.v !== DATASET_VERSION) throw new Error(`${dir} is a dataset of version ${manifest.v}; this checker reads version ${DATASET_VERSION}`);
		if (expect.originalId && manifest.originalId !== expect.originalId) throw new Error(`${dir} is a dataset of the original ${manifest.originalId.slice(0, 12)}, not ${expect.originalId.slice(0, 12)}`);
		if (expect.conditions && manifest.conditionsId !== conditionsId(expect.conditions)) throw new Error(`${dir} was produced under other conditions than this check's (${differing(manifest.conditions, expect.conditions).join(', ') || manifest.conditionsId})`);
		for (const t of expect.tables) {
			const has = manifest.tables[t];
			const want = expect.versions[t];
			if (!has || has.producerVersion !== want.version) throw new Error(`${dir} holds ${t} of producer version ${has?.producerVersion ?? 'none'}; this checker reads version ${want.version} (datasets.lock)`);
		}
		return new Dataset(dir, manifest, expect.versions);
	}

	/** Whether the dataset holds the route's routes row at the reader's version: without it, nothing of the route is read. */
	has(route: string): boolean {
		return this.holds('routes', route);
	}

	/**
	 * Whether the dataset holds `table` at the producer version the reader reads, and with a route, that route's rows of it beside
	 * the very input rows they were produced from (compose.ts choose). A table it lacks, or holds of another version, is observed live.
	 */
	holds(table: Table, route?: string): boolean {
		if (route === undefined || SITE_TABLES.has(table)) return this.manifest.tables[table]?.producerVersion === this.#versions[table].version;
		let held = this.#held.get(route);
		if (!held) this.#held.set(route, (held = new Set(choose([this.manifest], route, this.#versions, (_, t, r) => this.rowsDigest(t, r)).keys())));
		return held.has(table);
	}

	/** The digest of the route's rows of `table` as written: the manifest's, or, for a dataset produced before table productions, its lines'. */
	rowsDigest(table: Table, route: string): string {
		const recorded = this.manifest.produced?.[route]?.rows[table];
		if (recorded !== undefined) return recorded;
		this.#file(table, SITE_TABLES.has(table) ? undefined : bucketOf(route));
		return rowsDigest(this.#lines.get(tableFile(table, SITE_TABLES.has(table) ? undefined : bucketOf(route)))?.get(route) ?? []);
	}

	/** The layout owners the route's journeys were explored under (ownersDigest), when its production recorded them. */
	owners(route: string): string | undefined {
		return this.manifest.produced?.[route]?.inputs.controls?.owners;
	}

	#file(table: Table, bucket: number | undefined): Map<string, Row[]> {
		const name = tableFile(table, bucket);
		let byRoute = this.#loaded.get(name);
		if (byRoute) return byRoute;
		byRoute = new Map();
		const lines = new Map<string, string[]>();
		this.#loaded.set(name, byRoute);
		this.#lines.set(name, lines);
		const path = join(this.dir, name);
		if (!existsSync(path)) return byRoute;
		const blobs = new DirBlobs(join(this.dir, blobsDir(bucket)));
		for (const text of readFileSync(path, 'utf8').split('\n')) {
			if (!text) continue;
			const line = JSON.parse(text) as RowLine;
			const row: Row = { key: line.key, ...(line.route !== undefined ? { route: line.route } : {}), prov: line.prov, value: decode(line.value as Json, blobs) };
			const at = line.route ?? '';
			(byRoute.get(at) ?? byRoute.set(at, []).get(at)!).push(row);
			(lines.get(at) ?? lines.set(at, []).get(at)!).push(text);
		}
		return byRoute;
	}

	/** The rows of one route in one table, in the order they were written; a table the dataset does not hold for the route is an error, never read. */
	rows<T>(table: Table, route: string): readonly Row<T>[] {
		if (!this.holds(table, route)) throw new DatasetError(`the original ${this.manifest.originalId.slice(0, 12)}'s dataset holds no ${table} of producer version ${this.#versions[table].version} for ${route}`);
		return (this.#file(table, SITE_TABLES.has(table) ? undefined : bucketOf(route)).get(route) ?? []) as Row<T>[];
	}

	/** Every row of a site-wide table. */
	site<T>(table: Table): readonly Row<T>[] {
		return [...this.#file(table, undefined).values()].flat() as Row<T>[];
	}

	/** One row by its key; a missing row is an error, never a miss. */
	row<T>(table: Table, route: string, key: string): T {
		const found = this.rows<T>(table, route).find((r) => r.key === key);
		if (!found) throw new MissingRow(this.manifest.originalId, table, route, key);
		return found.value;
	}
}

/** The dataset lacks what a check asks of it, or holds it in another shape than its manifest says. */
export class DatasetError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'DatasetError';
	}
}

export class MissingRow extends DatasetError {
	constructor(originalId: string, table: Table, route: string, key: string) {
		super(`the original ${originalId.slice(0, 12)}'s dataset has no ${table} row ${JSON.stringify(key.split('\u0000').join(' | '))} for ${route}`);
		this.name = 'MissingRow';
	}
}

function differing(a: Conditions, b: Conditions): string[] {
	return (Object.keys({ ...a, ...b }) as (keyof Conditions)[]).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

/** Which bucket files and blob folders hold these routes' rows, and the site-wide tables: what a shard downloads. */
export function filesFor(manifest: Manifest, routes: readonly string[]): string[] {
	const buckets = new Set(routes.map(bucketOf));
	const files: string[] = ['manifest.json'];
	for (const t of TABLES) {
		if (SITE_TABLES.has(t)) {
			if (manifest.tables[t]?.rows) files.push(tableFile(t));
			continue;
		}
		// A table the dataset was produced without has no files.
		for (const b of manifest.tables[t]?.buckets ?? []) if (buckets.has(b)) files.push(tableFile(t, b));
	}
	files.push(blobsDir());
	for (const b of [...buckets].sort((x, y) => x - y)) files.push(blobsDir(b));
	return files;
}
