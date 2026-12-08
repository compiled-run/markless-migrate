// The run-level stages' measurements kept between checks: Lighthouse, PageSpeed Insights, the slow network, navigation
// timing and first-click waste, each per route. A route's measurement is taken back while what both sides serve for it is
// byte-identical to when it was measured (its served state, ship-key.ts), the stage's own code (stage-code.ts
// `runStageCode`) and the options it measures with are unchanged. Unchanged inputs give the same verdict: a timing measured
// again on them only adds the noise of a second sample. A measurement that could not be taken, or was skipped, is not kept.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { digest } from '../data/codec.ts';
import { routeDir, touch } from './ship-key.ts';

/** The run-level stages, by the name their code key is kept under. */
export type RunStage = 'lighthouse' | 'psi' | 'network' | 'navTiming' | 'waste';

export interface RunStageReuseOptions {
	/** Where the measurements are kept. */
	readonly dir: string;
	/** Each run-level stage's code key. */
	readonly code: ReadonlyMap<string, string>;
	/** Each route's served state, both sides; a route with none is measured. */
	readonly served: ReadonlyMap<string, string>;
}

const hash = (...parts: readonly string[]) => {
	const h = createHash('sha256');
	for (const part of parts) h.update(`${part.length}\0${part}`);
	return h.digest('base64url').slice(0, 32);
};

/** A measurement that holds a reason it is missing (`unavailable`, `skipped`, `failed`) anywhere in it. */
export function incomplete(value: unknown): boolean {
	if (value === null || typeof value !== 'object') return false;
	if (Array.isArray(value)) return value.some(incomplete);
	return Object.entries(value).some(([k, v]) => ((k === 'unavailable' || k === 'skipped') && typeof v === 'string') || (k === 'failed' && v === true) || incomplete(v));
}

/** Options as data for a key: functions and class instances by name only, a credential left out by the caller. */
export function plainOptions(value: unknown): unknown {
	if (typeof value === 'function') return '(function)';
	if (value === null || typeof value !== 'object') return value;
	if (Array.isArray(value)) return value.map(plainOptions);
	if (value instanceof Map) return [...value].map(([k, v]) => [plainOptions(k), plainOptions(v)]);
	if (value instanceof Set) return [...value].map(plainOptions);
	const proto = Object.getPrototypeOf(value);
	if (proto !== Object.prototype && proto !== null) return `(${proto?.constructor?.name ?? 'object'})`;
	return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plainOptions(v)]));
}

/**
 * Each route's measurement of `stage`: taken back for the routes whose key has one, measured for the rest (`measure` is
 * handed those alone), and kept when complete. `extra`: what else a route's measurement depends on.
 */
export async function measuredOnce<T>(reuse: RunStageReuseOptions | undefined, stage: RunStage, routes: readonly string[], options: unknown, measure: (routes: readonly string[]) => Promise<ReadonlyMap<string, T>>, more: { readonly extra?: (route: string) => unknown; readonly log?: (line: string) => void; readonly taken?: Set<string> } = {}): Promise<Map<string, T>> {
	const { extra = () => null, log, taken } = more;
	const code = reuse?.code.get(stage);
	const keyOf = (route: string) => {
		const served = reuse?.served.get(route);
		return reuse && code && served ? hash('run stage 1', stage, code, route, served, digest(plainOptions(options)), digest(plainOptions(extra(route)))) : undefined;
	};
	const kept = new Map<string, T>();
	const keys = new Map<string, string>();
	for (const route of routes) {
		const key = keyOf(route);
		if (!key) continue;
		keys.set(route, key);
		const path = join(routeDir(reuse!.dir, route), 'run-stages', `${key}.json`);
		try {
			kept.set(route, JSON.parse(await readFile(path, 'utf8')).value as T);
			await touch(path);
		} catch {}
	}
	const rest = routes.filter((r) => !kept.has(r));
	for (const route of kept.keys()) taken?.add(route);
	const measured = rest.length ? await measure(rest) : new Map<string, T>();
	for (const [route, value] of measured) {
		const key = keys.get(route);
		if (!key || incomplete(value)) continue;
		const at = join(routeDir(reuse!.dir, route), 'run-stages');
		await mkdir(at, { recursive: true });
		const path = join(at, `${key}.json`);
		await writeFile(`${path}.tmp`, JSON.stringify({ stage, route, value }));
		await rename(`${path}.tmp`, path);
	}
	if (reuse && routes.length) log?.(`--reuse: ${stage}: ${kept.size} of ${routes.length} route${routes.length === 1 ? '' : 's'} taken back, ${rest.length} measured\n`);
	return new Map(routes.flatMap((r) => (kept.has(r) ? [[r, kept.get(r)!] as const] : measured.has(r) ? [[r, measured.get(r)!] as const] : [])));
}
