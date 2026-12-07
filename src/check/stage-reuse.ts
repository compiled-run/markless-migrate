// Stage rows kept between checks: a stage of a route is answered from the row an earlier check observed while everything
// that row depends on is unchanged, and observed again otherwise. A row's key is made of:
//   - the route's served state (ship-key.ts): what NEW serves for it and what OLD serves for it;
//   - the run's flags for the route (what it is checked with: viewports, conditions, the stages switched on, ...);
//   - the code of that stage (stage-code.ts), not the whole checker's;
//   - the request the judge made of it (the judge works the request out from earlier rows);
//   - the page-load row it reads from (every stage after the load reads that row's captures).
// The judge always runs again, from the rows, so a change to judging reruns no browser. A row is kept only once its route's
// check ran to its end (not cut short by a deadline, the network or a bot wall), and a producer that threw is never kept.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { decode, digest, encode, spill, type Json } from '../data/codec.ts';
import type { Producers } from '../data/rows.ts';
import { DirBlobs } from '../data/store.ts';
import type { RouteStages, Stage } from './route-judge.ts';
import type { RouteResult } from './types.ts';

/** Stages observed afresh every check: what the run itself met (bot walls) and where failures sit in the source, which reads the source folders. */
export const LIVE_STAGES: ReadonlySet<string> = new Set(['wall', 'walls', 'locate']);

export interface StageReuseOptions {
	/** Where stage rows are kept. */
	readonly dir: string;
	/** Each stage's code key (stage-code.ts). */
	readonly code: ReadonlyMap<string, string>;
	/** Each route's served state, from both sides (ship-key.ts); a route with none is observed in full. */
	readonly served: ReadonlyMap<string, string>;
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
	constructor(options: StageReuseOptions, base: string, blobs?: DirBlobs) {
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
	async read(key: string): Promise<{ readonly value: unknown } | undefined> {
		let text: string;
		try {
			text = await readFile(join(this.#dir, `${key}.json`), 'utf8');
		} catch {
			return undefined;
		}
		const kept = JSON.parse(text) as { value: Json };
		return { value: decode(kept.value, this.#blobs) };
	}
	hold(key: string, stage: string, value: unknown): void {
		this.#pending.push({ key, stage, value });
	}
	/** Writes the rows this route observed, when its result may be kept. */
	async commit(result: RouteResult): Promise<number> {
		const pending = this.#pending;
		this.#pending = [];
		if (result.infrastructure || result.blocked || result.only) return 0;
		await mkdir(this.#dir, { recursive: true });
		for (const { key, stage, value } of pending) {
			const path = join(this.#dir, `${key}.json`);
			await writeFile(`${path}.tmp`, JSON.stringify({ stage, value: spill(encode(value, this.#blobs), this.#blobs) }));
			await rename(`${path}.tmp`, path);
		}
		await this.#blobs.flush();
		return pending.length;
	}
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
export function reusing(produce: Producers, store: RouteStageStore, adopt: (value: RouteStages['load']['value']) => Promise<void>): Producers {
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
				if (key) store.hold(key, stage, value);
				if (!LIVE_STAGES.has(stage)) store.tally.observed.push(stage);
			}
			if (stage === 'load') upstream = digest(value);
			return value;
		};
	}
	return out as unknown as Producers;
}
