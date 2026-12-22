// Stage rows kept between checks: a stage of a route is answered from the row an earlier check observed while everything
// that row depends on is unchanged, and observed again otherwise. A row's key is made of:
//   - the route's served state (ship-key.ts): what NEW serves for it and what OLD serves for it;
//   - the run's flags for the route (what it is checked with: viewports, conditions, the stages switched on, ...);
//   - the code of that stage (stage-code.ts), not the whole checker's;
//   - the request the judge made of it (the judge works the request out from earlier rows);
//   - the page-load row it reads from (every stage after the load reads that row's captures).
// The judge always runs again, from the rows, so a change to judging reruns no browser. A route cut short by the network or a
// bot wall keeps no row; one stopped at its time limit keeps the rows of the stages that finished before it (`commitFinished`);
// a producer that threw, or returned after the deadline closed the route's pages, is never kept.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { decode, digest, encode, spill, type Json } from '../data/codec.ts';
import type { Producers } from '../data/rows.ts';
import { DirBlobs } from '../data/store.ts';
import type { RouteStages, Stage } from './route-judge.ts';
import { touch, type Closures } from './ship-key.ts';
import type { RouteResult } from './types.ts';

/** Stages observed afresh every check: what the run itself met (bot walls, the role's session), and where failures sit in the source, which reads the source folders. */
export const LIVE_STAGES: ReadonlySet<string> = new Set(['wall', 'walls', 'locate', 'sessionMarks', 'sessionKept']);

export interface StageReuseOptions {
	/** Where stage rows are kept. */
	readonly dir: string;
	/** Each stage's code key (stage-code.ts). */
	readonly code: ReadonlyMap<string, string>;
	/** Each route's served state, from both sides (ship-key.ts); a route with none is observed in full. */
	readonly served: ReadonlyMap<string, string>;
	/** The build's packs, for taking journeys back control by control (journey-reuse.ts). */
	readonly closures?: Pick<Closures, 'packs' | 'packOfFile' | 'packMembers'>;
	/** Per route: every module its handlers can run, with its code hash, so a journey's packs count only what the route can run. */
	readonly modules?: ReadonlyMap<string, ReadonlyMap<string, string>>;
	/** Where each route's tally is appended for the run's reuse account (stage-tally.ts). */
	readonly tallies?: string;
}

/** What one route's check took from kept rows and what it observed. */
export interface StageTally {
	readonly reused: string[];
	readonly observed: string[];
}

const hash = (...parts: readonly string[]) => {
	const h = createHash('sha256');
	for (const part of parts) h.update(`${part.length}\0${part}`);
	return h.digest('base64url').slice(0, 32);
};

/** One route's kept rows: read as the judge asks, written only by `commit` once the route's check ran to its end. */
export class RouteStageStore {
	readonly tally: StageTally = { reused: [], observed: [] };
	readonly #dir: string;
	readonly #blobs: DirBlobs;
	readonly #base: string;
	readonly #code: ReadonlyMap<string, string>;
	#pending: { key: string; stage: string; value: unknown }[] = [];
	readonly #answer: ((path: string) => Promise<string | undefined>) | undefined;
	#answers: Promise<Map<string, string> | undefined> | undefined;
	/** `answer`: what the new app's server answers a GET of a path now (`fetchAnswer`); without it, rows kept with server answers are not read. */
	constructor(options: StageReuseOptions, base: string, blobs?: DirBlobs, answer?: (path: string) => Promise<string | undefined>) {
		this.#answer = answer;
		this.#dir = options.dir;
		this.#code = options.code;
		this.#base = base;
		this.#blobs = blobs ?? new DirBlobs(join(options.dir, 'blobs'), mkdir(join(options.dir, 'blobs'), { recursive: true }).then(() => {}));
	}
	/** The key of a stage's row, or undefined when the stage is not kept. */
	key(stage: string, request: unknown, upstream: string): string | undefined {
		const code = this.#code.get(stage);
		if (!code || LIVE_STAGES.has(stage)) return undefined;
		return hash('stage row 1', this.#base, stage, code, digest(request), upstream);
	}
	/**
	 * The server answers this route's kept rows were observed with, each fetched again now: undefined (so no row is read) when
	 * any answers otherwise, or cannot be fetched. A route whose rows were kept with none has an empty map.
	 */
	#verified(): Promise<Map<string, string> | undefined> {
		return (this.#answers ??= (async () => {
			let kept: Record<string, string>;
			try {
				kept = JSON.parse(await readFile(join(this.#dir, `answers-${this.#base}.json`), 'utf8')) as Record<string, string>;
			} catch {
				return new Map();
			}
			const now = new Map<string, string>();
			for (const [path, hash] of Object.entries(kept)) {
				const got = this.#answer ? await this.#answer(path) : undefined;
				if (got !== hash) return undefined;
				now.set(path, hash);
			}
			return now;
		})());
	}
	/** Whether rows kept for this route may be read: every server answer they were observed with is answered the same now. */
	async usable(): Promise<boolean> {
		return Boolean(await this.#verified());
	}
	async read(key: string): Promise<{ readonly value: unknown } | undefined> {
		if (!(await this.#verified())) return undefined;
		let text: string;
		try {
			text = await readFile(join(this.#dir, `${key}.json`), 'utf8');
		} catch {
			return undefined;
		}
		const kept = JSON.parse(text) as { value: Json };
		// The blobs the row reads are marked used with it, so a store prunes neither while checks use the row.
		const used = new Set<string>();
		const value = decode(kept.value, { put: (bytes) => this.#blobs.put(bytes), get: (sha) => (used.add(sha), this.#blobs.get(sha)) });
		await Promise.all([touch(join(this.#dir, `${key}.json`)), ...[...used].map((sha) => touch(join(this.#dir, 'blobs', sha)))]);
		return { value };
	}
	hold(key: string, stage: string, value: unknown): void {
		this.#pending.push({ key, stage, value });
	}
	/** Writes the rows this route observed, when its result may be kept, with every server answer its pages read (`answered`) beside them. */
	async commit(result: RouteResult, answered?: ReadonlyMap<string, string>): Promise<number> {
		if (result.infrastructure || result.blocked || result.only) {
			this.#pending = [];
			return 0;
		}
		return this.commitFinished(answered);
	}
	/**
	 * Writes the rows of the stages that finished, for a route stopped at its time limit: each was observed in full before the
	 * deadline closed the route's pages (`reusing` holds nothing after), so it is kept as any finished stage is.
	 */
	async commitFinished(answered?: ReadonlyMap<string, string>): Promise<number> {
		const pending = this.#pending;
		this.#pending = [];
		await mkdir(this.#dir, { recursive: true });
		// What the rows read back took from the server, and what this check's own observations did.
		const answers = new Map([...((this.#answers && (await this.#answers)) ?? []), ...(answered ?? [])]);
		const answersPath = join(this.#dir, `answers-${this.#base}.json`);
		await writeFile(`${answersPath}.tmp`, JSON.stringify(Object.fromEntries([...answers].sort(([a], [b]) => (a < b ? -1 : 1)))));
		await rename(`${answersPath}.tmp`, answersPath);
		for (const { key, stage, value } of pending) {
			const path = join(this.#dir, `${key}.json`);
			await writeFile(`${path}.tmp`, JSON.stringify({ stage, value: spill(encode(value, this.#blobs), this.#blobs) }));
			await rename(`${path}.tmp`, path);
		}
		await this.#blobs.flush();
		return pending.length;
	}
}

/** What `origin`'s server answers a GET of `path` now, as the browser side records it (browser.ts `answered`): its status and the sha256 of its body. */
export function fetchAnswer(origin: string, headers: Readonly<Record<string, string>> = {}): (path: string) => Promise<string | undefined> {
	return async (path) => {
		try {
			const res = await fetch(new URL(path, origin), { headers: { ...headers }, redirect: 'manual' });
			return `${res.status} ${createHash('sha256').update(new Uint8Array(await res.arrayBuffer())).digest('base64url')}`;
		} catch {
			return undefined;
		}
	};
}

/** The base of a route's row keys: its served state and the run's flags for it. Undefined when the route has no served state. */
export function routeBase(options: StageReuseOptions, route: string, flags: unknown): string | undefined {
	const served = options.served.get(route);
	return served ? hash('route', route, served, digest(flags)) : undefined;
}

/**
 * The producers, each stage answered from a kept row when there is one. `adopt` is told of a kept page-load row, so what the
 * producers derive from a load they made (the captures later stages read) is set from it.
 */
export function reusing(produce: Producers, store: RouteStageStore, adopt: (value: RouteStages['load']['value']) => Promise<void>, open: () => boolean = () => true): Producers {
	let upstream = '';
	const out = {} as Record<Stage, (request: unknown) => Promise<unknown>>;
	for (const stage of Object.keys(produce) as Stage[]) {
		out[stage] = async (request: unknown) => {
			const key = store.key(stage, request, stage === 'load' ? '' : upstream);
			const kept = key ? await store.read(key) : undefined;
			let value: unknown;
			if (kept) {
				value = kept.value;
				store.tally.reused.push(stage);
				if (stage === 'load') await adopt(value as RouteStages['load']['value']);
			} else {
				value = await (produce[stage] as (r: unknown) => Promise<unknown>)(request);
				// What a stage returns once the route's deadline closed its pages is not what it observes: it is never kept.
				if (key && open()) store.hold(key, stage, value);
				if (!LIVE_STAGES.has(stage)) store.tally.observed.push(stage);
			}
			if (stage === 'load') upstream = digest(value);
			return value;
		};
	}
	return out as unknown as Producers;
}
