// A route stopped at its time limit continues instead of starting over: what its check finished is kept as it finishes, and
// the next part of the same run (`--continue-dir`, a later shard) takes it back and does only what is left, under the same
// limit, until the route has a full verdict.
//
// What is kept, in the route's folder of the continue dir:
//   - every stage row the judge asked for and got (rows/), keyed by the stage, the request the judge made of it and the
//     page-load row it reads, as stage-reuse.ts keys rows: the judge works its requests out from earlier rows, so a part that
//     takes the same rows back asks for the same stages, and the first stage it has no row for is where the last part stopped;
//   - inside a stage too long for one limit, its own units of work as each finishes (units/): the journeys stage's exploration
//     control by control, its replays batch by batch, then each of its later parts;
//   - the server answers the new app gave the route's pages (answers.json), so rows kept for later runs carry every answer they read;
//   - each part's seconds and what it kept (parts.json).
// Every write happens while the route's check is still running: what a stage returns after its deadline closed the pages is
// never kept. A part that keeps nothing new is the last: the stage it stopped in does not fit the limit even alone.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { decode, digest, encode, spill, type Json } from '../data/codec.ts';
import type { Producers } from '../data/rows.ts';
import { DirBlobs } from '../data/store.ts';
import type { RouteStages, Stage } from './route-judge.ts';
import { routeDir } from './ship-key.ts';
import { LIVE_STAGES } from './stage-reuse.ts';

/** The cause a route stopped at its time limit is given when a later part continues it: not a verdict yet, never passed. */
export const CONTINUES = 'check continues';

/** One result per route of the parts a run checked it in: a later part's result stands for a part that continued, the one with a verdict first, else the one that got furthest. Routes no part continued are left as they are. */
export function latestParts<T extends { readonly route: string; readonly role?: string; readonly infrastructure?: { readonly cause?: string }; readonly continued?: { readonly parts: readonly unknown[] } }>(routes: readonly T[]): T[] {
	const id = (r: T) => `${r.role ?? ''}\u0000${r.route}`;
	const rank = (r: T) => (r.infrastructure?.cause === CONTINUES ? (r.continued?.parts.length ?? 1) : Infinity);
	const continued = new Set(routes.filter((r) => r.infrastructure?.cause === CONTINUES).map(id));
	const best = new Map<string, T>();
	for (const r of routes) if (continued.has(id(r)) && rank(r) > (best.has(id(r)) ? rank(best.get(id(r))!) : -1)) best.set(id(r), r);
	return routes.filter((r) => !continued.has(id(r)) || best.get(id(r)) === r);
}

/** `--continue-dir`: where each route's finished work is kept for the next part. */
export interface ContinueOptions {
	readonly dir: string;
	/** Journeys a replay unit replays (default REPLAY_BATCH). */
	readonly batch?: number;
}

/** Journeys one unit of the journeys stage replays: about 2 to 6 minutes of a heavy page's replays on a hosted runner (estimated from run 47991461902: 504 journeys in more than 1313 s). */
export const REPLAY_BATCH = 25;

/** One part of a continued route: how long it ran and what it kept that no part before it had. */
export interface ContinuePart {
	readonly seconds: number;
	readonly rows: number;
	readonly units: number;
	/** Why it ended: the route's verdict, or its limit. */
	readonly ended: 'verdict' | 'limit';
}

/** What a route's result says of the parts it was checked in, when there was more than one. */
export interface Continued {
	readonly parts: readonly ContinuePart[];
	/** The stages split by their own units of work, and the units: "journeys: exploration by control, replays in batches of 25". */
	readonly split: readonly string[];
}

const hash = (...parts: readonly string[]) => {
	const h = createHash('sha256');
	for (const part of parts) h.update(`${part.length}\0${part}`);
	return h.digest('base64url').slice(0, 32);
};

async function writeJson(path: string, value: unknown): Promise<void> {
	await writeFile(`${path}.tmp`, JSON.stringify(value));
	await rename(`${path}.tmp`, path);
}

/** One route's kept work in the continue dir. */
export class Continuation {
	readonly route: string;
	readonly batch: number;
	readonly #dir: string;
	readonly #base: string;
	readonly #open: () => boolean;
	readonly #blobs: DirBlobs;
	readonly #started = Date.now();
	#parts: ContinuePart[] = [];
	#split = new Set<string>();
	#kept = { rows: 0, units: 0 };
	#ready: Promise<void> | undefined;
	/**
	 * `base`: what the route is checked with (its role and the run's flags for it); work kept under another base is not this
	 * check's and is dropped. `open`: whether the route's check is still running, so what it returns may be kept.
	 */
	constructor(options: ContinueOptions, route: string, base: unknown, open: () => boolean) {
		this.route = route;
		this.batch = options.batch ?? REPLAY_BATCH;
		this.#dir = routeDir(options.dir, route);
		this.#base = hash('continuation 1', route, digest(base));
		this.#open = open;
		this.#blobs = new DirBlobs(join(this.#dir, 'blobs'), mkdir(join(this.#dir, 'blobs'), { recursive: true }).then(() => {}));
	}
	/** Reads what earlier parts kept, dropping it when it was kept for another check of the route. */
	ready(): Promise<void> {
		return (this.#ready ??= (async () => {
			const meta = await readFile(join(this.#dir, 'meta.json'), 'utf8').then((t) => JSON.parse(t) as { base: string; parts: ContinuePart[]; split: string[] }, () => undefined);
			if (meta && meta.base !== this.#base) await Promise.all(['rows', 'units', 'answers.json'].map((p) => rm(join(this.#dir, p), { recursive: true, force: true })));
			if (meta?.base === this.#base) {
				this.#parts = meta.parts;
				this.#split = new Set(meta.split);
			}
			await mkdir(join(this.#dir, 'rows'), { recursive: true });
			await mkdir(join(this.#dir, 'units'), { recursive: true });
		})());
	}
	/** The parts before this one. */
	get earlier(): readonly ContinuePart[] {
		return this.#parts;
	}
	get open(): boolean {
		return this.#open();
	}
	#key(kind: string, ...parts: readonly string[]): string {
		return hash(this.#base, kind, ...parts);
	}
	async #read(path: string): Promise<{ value: unknown } | undefined> {
		await this.ready();
		let text: string;
		try {
			text = await readFile(path, 'utf8');
		} catch {
			return undefined;
		}
		return { value: decode((JSON.parse(text) as { value: Json }).value, this.#blobs) };
	}
	async #write(path: string, what: string, value: unknown): Promise<boolean> {
		await this.ready();
		if (!this.#open()) return false;
		const json = spill(encode(value, this.#blobs), this.#blobs);
		await this.#blobs.flush();
		await writeJson(path, { what, value: json });
		return true;
	}
	/** The key of a stage's row, as the judge asked for it after the page-load row `upstream`; undefined for a stage observed afresh every check. */
	rowKey(stage: string, request: unknown, upstream: string): string | undefined {
		return LIVE_STAGES.has(stage) ? undefined : this.#key('row', stage, digest(request), upstream);
	}
	readRow(key: string) {
		return this.#read(join(this.#dir, 'rows', `${key}.json`));
	}
	async keepRow(key: string, stage: string, value: unknown): Promise<void> {
		if (await this.#write(join(this.#dir, 'rows', `${key}.json`), stage, value)) this.#kept.rows++;
	}
	/**
	 * One unit of a stage's own work: taken back when an earlier part finished it, else done and kept. `name` says what the unit
	 * is and `inputs` everything it depends on, so a unit asked with other inputs is done again. `split` names how its stage
	 * is split, for the report.
	 */
	async unit<T>(split: string, name: string, inputs: unknown, work: () => Promise<T>): Promise<T> {
		this.#split.add(split);
		const path = join(this.#dir, 'units', `${this.#key('unit', name, digest(inputs))}.json`);
		const kept = await this.#read(path);
		if (kept) return kept.value as T;
		const value = await work();
		if (await this.#write(path, name, value)) this.#kept.units++;
		return value;
	}
	/** The new app's answers to the route's pages' own requests, kept by earlier parts. */
	async answers(): Promise<Map<string, string>> {
		await this.ready();
		const text = await readFile(join(this.#dir, 'answers.json'), 'utf8').catch(() => '{}');
		return new Map(Object.entries(JSON.parse(text) as Record<string, string>));
	}
	async keepAnswers(answered: ReadonlyMap<string, string>): Promise<void> {
		await this.ready();
		const all = new Map([...(await this.answers()), ...answered]);
		await writeJson(join(this.#dir, 'answers.json'), Object.fromEntries([...all].sort(([a], [b]) => (a < b ? -1 : 1))));
	}
	/** What this part kept that earlier parts had not. */
	get kept(): { readonly rows: number; readonly units: number } {
		return { ...this.#kept };
	}
	/** Ends this part: its seconds and what it kept go beside the work, and the parts so far are what the route's result reports. */
	async end(ended: ContinuePart['ended']): Promise<Continued> {
		await this.ready();
		const part: ContinuePart = { seconds: Math.round((Date.now() - this.#started) / 1000), ...this.#kept, ended };
		this.#parts = [...this.#parts, part];
		const split = [...this.#split].sort();
		if (ended === 'verdict') await rm(this.#dir, { recursive: true, force: true });
		else await writeJson(join(this.#dir, 'meta.json'), { base: this.#base, parts: this.#parts, split });
		return { parts: this.#parts, split };
	}
}

/** Whether the continue dir holds work an earlier part kept for `route`. */
export const hasContinuation = (dir: string, route: string): boolean => existsSync(join(routeDir(dir, route), 'meta.json'));

/**
 * The producers, each stage answered from the row an earlier part kept when there is one, else observed and kept as it
 * returns. `adopt` is told of a kept page-load row, so what the producers derive from a load (the captures later stages
 * read) is set from it, as after a load they made.
 */
export function continuing(produce: Producers, cont: Continuation, adopt: (value: RouteStages['load']['value']) => Promise<void>): Producers {
	let upstream = '';
	const out = {} as Record<Stage, (request: unknown) => Promise<unknown>>;
	for (const stage of Object.keys(produce) as Stage[]) {
		out[stage] = async (request: unknown) => {
			const key = cont.rowKey(stage, request, stage === 'load' ? '' : upstream);
			const kept = key ? await cont.readRow(key) : undefined;
			let value: unknown;
			if (kept) {
				value = kept.value;
				if (stage === 'load') await adopt(value as RouteStages['load']['value']);
			} else {
				value = await (produce[stage] as (r: unknown) => Promise<unknown>)(request);
				if (key) await cont.keepRow(key, stage, value);
			}
			if (stage === 'load') upstream = digest(value);
			return value;
		};
	}
	return out as unknown as Producers;
}

/** How a continued route's parts read in its report: "checked in 3 parts (3600 s, 3600 s, 1210 s); journeys: ...". */
export function continuedText(c: Continued): string {
	return `checked in ${c.parts.length} part${c.parts.length === 1 ? '' : 's'} (${c.parts.map((p) => `${p.seconds} s`).join(', ')})${c.split.length ? `; split by its own units of work: ${c.split.join('; ')}` : ''}`;
}
