// The report so far of a check run (check.yml, or the pipeline's check stage), readable at any moment while it runs and
// after it was cancelled or timed out, with no merge step:
//
//   node scripts/check-report.ts <run id> [--repo <owner/name>] [--dir <download dir>]   the report of one run
//   node scripts/check-report.ts active [--repo <owner/name>] [--since <minutes>]        every check or pipeline run in progress, and those that ended in the last <minutes> (default 30)
//   node scripts/check-report.ts compare <download dir> <merged report.json>             exits 1 unless the report so far groups as the merged report does
//
// It reads what each shard uploads: `check-shards` (the shard files and waves.json), `check-route-<shard>-<n>` (one route's
// verdict, uploaded the moment the route finished, scripts/route-stream.ts) and `check-verdicts-<shard>` (the shard's routes
// as the merge reads them, uploaded when the shard ends, however it ends). A shard's final verdicts replace its streamed ones.
// The jobs' states say which shards are still running or waiting for a runner. Each engine's own passes over the routes
// (jobs of their own, `check --engine-pass`) upload the same under `check-<engine>-route-<shard>-<n>` and
// `check-<engine>-verdicts-<shard>`, their shard files under `check-shards/<engine>/`: each engine is reported apart (done,
// red, not finished), and what a finished pass found is folded into its route as the merge folds it.
import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { CONTINUES, latestParts } from '../src/check/continuation.ts';
import { ENGINE_NAMES, ENGINES, foldEngine, type Engine, type EnginePass } from '../src/check/engines.ts';
import { shareLayoutLater } from '../src/check/report-judge.ts';
import type { RouteResult } from '../src/check/types.ts';
import { cause, readReport, state, unfinished, type Waves } from './check-shards.ts';

const run = promisify(execFile);

interface Targets {
	readonly routes: string[];
	readonly endpoints?: string[];
	readonly redirects?: string[];
}

export interface Route {
	readonly route: string;
	readonly role?: string;
	readonly ok: boolean;
	readonly blocked?: unknown;
	readonly infrastructure?: { readonly message?: string; readonly cause?: string };
	readonly notPorted?: unknown;
	readonly failures?: readonly { readonly dimension: string; readonly check: string; readonly actual?: string; readonly accepted?: unknown; readonly engine?: string }[];
	readonly sharedLater?: unknown;
	readonly enginePasses?: readonly EnginePass[];
	readonly coverage?: { readonly elements?: readonly { readonly shared?: string }[] };
	readonly continued?: { readonly parts: readonly { readonly seconds: number }[] };
}

export type ShardState = 'waiting' | 'running' | 'ended';

/** What one engine's own passes (jobs of their own) have uploaded so far, and their jobs' states. */
export interface EngineUploaded {
	readonly shards: ReadonlyMap<number, Targets>;
	readonly finals: Uploaded['finals'];
	readonly streamed: Uploaded['streamed'];
	readonly jobs: Uploaded['jobs'];
}

/** What a run has uploaded so far, and its jobs' states. */
export interface Uploaded {
	readonly shards: ReadonlyMap<number, Targets>;
	readonly waves?: Waves;
	/** check-verdicts-<shard>: the shard ended. */
	readonly finals: ReadonlyMap<number, { readonly routes: readonly Route[]; readonly stopped: readonly { readonly route: string; readonly stages: readonly string[] }[] }>;
	/** check-route-<shard>-<n>, in upload order. */
	readonly streamed: ReadonlyMap<number, readonly Route[]>;
	/** Each shard's jobs; a shard no job names yet is waiting. */
	readonly jobs: ReadonlyMap<number, { readonly state: ShardState; readonly conclusion?: string }>;
	/** The run ended (finished, cancelled or timed out): a route with no verdict now never gets one. */
	readonly ended: boolean;
	/** check-continued: each route a shard stopped at its limit, continued in a later shard of its own (check-shards.ts continue-plan). */
	readonly continued?: ReadonlyMap<number, { readonly route: string; readonly from: number }>;
	/** Each engine's own passes, for the engines the run dealt routes to. */
	readonly engines?: ReadonlyMap<Engine, EngineUploaded>;
}

/** One engine's own passes so far: routes done, red in that engine, not finished (never counted as passed), and still to come. */
export interface EngineSoFar {
	readonly engine: Engine;
	readonly total: number;
	readonly done: number;
	readonly red: number;
	readonly notFinished: NotFinished[];
	readonly running: { readonly shard: number; readonly left: string[] }[];
	readonly waiting: { readonly shard: number; readonly left: string[] }[];
}

export interface NotFinished {
	readonly route: string;
	readonly role?: string;
	readonly why: string;
}

export interface SoFar {
	/** Every route with a verdict, and every route that will never get one, as the merge would list it. */
	readonly routes: Route[];
	/** The run's pages; its endpoints and redirects (a few HTTP requests each, no browser) are counted apart in `others`. */
	readonly total: number;
	/** The run's endpoints and redirects: how many, how many have a result, and their paths. */
	readonly others: { readonly total: number; readonly done: number; readonly paths: ReadonlySet<string> };
	/** Routes whose verdict came from the stream while their shard runs: page load, navigation and shared-layout rows are added when the shard ends. */
	readonly early: number;
	readonly notFinished: NotFinished[];
	/** Routes a shard stopped at its limit that a later part of the run is continuing: no verdict yet, never counted as passed. */
	readonly continuing: NotFinished[];
	/** Each unfinished shard's pages left, and how many of its endpoints and redirects are left when it has any. */
	readonly running: { readonly shard: number; readonly left: string[]; readonly others?: number }[];
	readonly waiting: { readonly shard: number; readonly left: string[]; readonly others?: number }[];
	readonly first?: { readonly done: number; readonly routes: number; readonly shards: readonly number[] };
	/** Routes sharing a layout whose owner has no verdict yet: their shared controls' rows come with the owner's. */
	readonly awaitingOwner: number;
	/** Each engine's own passes, apart from Chromium's verdicts, which never wait for them. */
	readonly engines: EngineSoFar[];
}

const key = (r: { route: string; role?: string }) => `${r.role ?? ''}\u0000${r.route}`;
const label = (r: { route: string; role?: string }) => (r.role ? `${r.route} as ${r.role}` : r.route);
const targetsOf = (t: Targets) => [...t.routes, ...(t.endpoints ?? []), ...(t.redirects ?? [])];

/** The report so far from what the run uploaded: the routes as the merge would join them, and what is still to come. */
export function soFar(up: Uploaded): SoFar {
	const routes: Route[] = [];
	const notFinished: NotFinished[] = [];
	const running: SoFar['running'][number][] = [];
	const waiting: SoFar['waiting'][number][] = [];
	let early = 0;
	let total = 0;
	const paths = new Set([...up.shards.values()].flatMap((t) => [...(t.endpoints ?? []), ...(t.redirects ?? [])]));
	for (const [n, targets] of [...up.shards].sort((a, b) => a[0] - b[0])) {
		total += targets.routes.length;
		const final = up.finals.get(n);
		const job = up.jobs.get(n) ?? { state: 'waiting' as const };
		if (final) {
			routes.push(...final.routes);
			for (const s of final.stopped) {
				const why = `shard ${n} stopped before this route had a result${job.conclusion ? ` (${job.conclusion})` : ''}${s.stages.length ? `; stages done: ${s.stages.join(', ')}` : ''}`;
				routes.push({ route: s.route, ok: false, infrastructure: { cause: 'shard not finished', message: why } });
			}
			continue;
		}
		const latest = new Map<string, Route>();
		// A streamed route is marked as the check marks it after its last route when it reads a layout survey, as check.yml's
		// shards do: one with shared layout controls takes their rows from the routes that own them (roleCompared).
		for (const r of up.streamed.get(n) ?? []) latest.set(key(r), r.coverage?.elements?.some((e) => e.shared) ? { ...r, sharedLater: true } : r);
		routes.push(...latest.values());
		const got = new Set([...latest.values()].map((r) => r.route));
		const left = targetsOf(targets).filter((r) => !got.has(r));
		if (up.ended || job.state === 'ended') {
			// The shard ended and its final verdicts never came (its runner was lost): what it streamed is what the merge reads from its progress files.
			const why = `shard ${n} ended with no final verdicts${job.conclusion ? ` (${job.conclusion})` : ''}, before this route had a result`;
			for (const route of left) routes.push({ route, ok: false, infrastructure: { cause: 'shard not finished', message: why } });
			continue;
		}
		early += latest.size;
		const pagesLeft = left.filter((r) => !paths.has(r));
		const othersLeft = left.length - pagesLeft.length;
		if (left.length) (job.state === 'running' ? running : waiting).push({ shard: n, left: pagesLeft, ...(othersLeft ? { others: othersLeft } : {}) });
	}
	// A route a shard stopped at its limit continues in a later shard of its own: that shard's result stands for it once it has one.
	for (const [n, c] of up.continued ?? []) {
		const got = up.finals.get(n)?.routes ?? up.streamed.get(n) ?? [];
		routes.push(...got.filter((r) => r.route === c.route));
	}
	routes.splice(0, routes.length, ...latestParts(routes));
	const continuing: NotFinished[] = [];
	const onward = (route: string): string | undefined => {
		if (up.ended) return undefined;
		// The newest round's shard for the route: once it ended with the route still continuing, the next round takes it.
		const planned = [...(up.continued ?? [])].filter(([, c]) => c.route === route).sort((x, y) => y[0] - x[0])[0];
		const job = planned && up.jobs.get(planned[0]);
		if (!planned || job?.state === 'ended') return 'waiting for a later shard to continue it';
		return job?.state === 'running' ? `continuing in shard ${planned[0]}` : `waiting for a runner to continue it in shard ${planned[0]}`;
	};
	// A route sharing a layout takes the rows of its shared controls from the route that owns them, as the merge does; while
	// the owner has no verdict yet, the route is left as it is rather than called red for an owner that is still running.
	const have = new Set(routes.map(key));
	const inRun = new Set([...up.shards.values()].flatMap(targetsOf));
	const ownersIn = (r: Route) => (r.coverage?.elements ?? []).filter((e) => e.shared).every((e) => have.has(key({ route: e.shared!, ...(r.role ? { role: r.role } : {}) })) || !inRun.has(e.shared!));
	const shared = shareLayoutLater(routes as never) as unknown as Route[];
	let awaitingOwner = 0;
	const joined = routes.map((r, i) => {
		if (!r.sharedLater || ownersIn(r)) return shared[i]!;
		awaitingOwner++;
		return r;
	});
	const engines: EngineSoFar[] = [];
	let folded = joined;
	for (const [engine, e] of [...(up.engines ?? [])].sort((a, b) => ENGINES.indexOf(a[0]) - ENGINES.indexOf(b[0]))) {
		const pass = enginePasses(engine, e, up.ended);
		const name = ENGINE_NAMES[engine];
		let done = 0;
		let red = 0;
		folded = folded.map((r) => {
			const got = pass.results.get(key(r));
			const why = pass.missing.get(r.route);
			if (!got && why === undefined) return r;
			const out = foldEngine(r as unknown as RouteResult, engine, got, why) as unknown as Route;
			const finished = out.enginePasses?.find((p) => p.engine === name)?.finished;
			if (finished) {
				done++;
				if ((out.failures ?? []).some((f) => f.engine === name && !f.accepted)) red++;
			}
			return out;
		});
		const notDone = folded.flatMap((r) => (r.enginePasses ?? []).filter((p) => p.engine === name && !p.finished).map((p) => ({ route: r.route, ...(r.role ? { role: r.role } : {}), why: p.why ?? 'not finished' })));
		engines.push({ engine, total: [...e.shards.values()].reduce((n, t) => n + t.routes.length, 0), done, red, notFinished: notDone, running: pass.running, waiting: pass.waiting });
	}
	for (const r of unfinished(joined as never) as unknown as Route[]) {
		const next = r.infrastructure?.cause === CONTINUES ? onward(r.route) : undefined;
		if (next) continuing.push({ route: r.route, ...(r.role ? { role: r.role } : {}), why: `${next}; so far: ${r.infrastructure?.message ?? ''}` });
		else notFinished.push({ route: r.route, ...(r.role ? { role: r.role } : {}), why: r.infrastructure?.message ?? r.failures?.find((f) => f.check === 'the check of this route')?.actual ?? 'not checked to the end' });
	}
	const firstShards = up.waves?.first ?? [];
	const firstRoutes = firstShards.flatMap((n) => up.shards.get(n)?.routes ?? []);
	const doneKeys = new Set(joined.filter((r) => !r.infrastructure || r.blocked).map((r) => r.route));
	return {
		routes: folded,
		total,
		others: { total: paths.size, done: [...paths].filter((r) => doneKeys.has(r)).length, paths },
		early,
		notFinished,
		continuing,
		running,
		waiting,
		...(firstShards.length ? { first: { done: firstRoutes.filter((r) => doneKeys.has(r)).length, routes: firstRoutes.length, shards: firstShards } } : {}),
		awaitingOwner,
		engines,
	};
}

/**
 * One engine's pass results so far: each route's result (a shard's final verdicts, else what it streamed), the routes that
 * will never get one with why (their shard ended without them), and the routes still to come in shards running or waiting.
 */
export function enginePasses(engine: Engine, e: EngineUploaded, ended: boolean): { results: Map<string, RouteResult>; missing: Map<string, string>; running: { shard: number; left: string[] }[]; waiting: { shard: number; left: string[] }[] } {
	const name = ENGINE_NAMES[engine];
	const results = new Map<string, RouteResult>();
	const missing = new Map<string, string>();
	const running: { shard: number; left: string[] }[] = [];
	const waiting: { shard: number; left: string[] }[] = [];
	for (const [n, targets] of [...e.shards].sort((a, b) => a[0] - b[0])) {
		const final = e.finals.get(n);
		const job = e.jobs.get(n) ?? { state: 'waiting' as const };
		const got = final ? final.routes : (e.streamed.get(n) ?? []);
		for (const r of got) results.set(key(r), r as unknown as RouteResult);
		if (final) {
			for (const s of final.stopped) missing.set(s.route, `${name} shard ${n} stopped before this route had a result${job.conclusion ? ` (${job.conclusion})` : ''}${s.stages.length ? `; stages done: ${s.stages.join(', ')}` : ''}`);
			continue;
		}
		const have = new Set(got.map((r) => r.route));
		const left = targets.routes.filter((r) => !have.has(r));
		if (ended || job.state === 'ended') for (const route of left) missing.set(route, `${name} shard ${n} ended with no final verdicts${job.conclusion ? ` (${job.conclusion})` : ''}, before this route had a result`);
		else if (left.length) (job.state === 'running' ? running : waiting).push({ shard: n, left });
	}
	return { results, missing, running, waiting };
}

/** Every open failure of every route, grouped by its cause across routes (src: the merged summary's causes), the groups holding the most routes first. */
export function causeGroups(routes: readonly Route[]): { cause: string; routes: string[]; rows: number }[] {
	const by = new Map<string, { routes: Set<string>; rows: number }>();
	for (const r of routes)
		for (const f of (r.failures ?? []).filter((f) => !f.accepted)) {
			const c = cause(f);
			const g = by.get(c) ?? by.set(c, { routes: new Set(), rows: 0 }).get(c)!;
			g.routes.add(label(r));
			g.rows++;
		}
	return [...by].map(([c, g]) => ({ cause: c, routes: [...g.routes].sort(), rows: g.rows })).sort((a, b) => b.routes.length - a.routes.length || b.rows - a.rows || (a.cause < b.cause ? -1 : 1));
}

/** How many routes are in each state (green, red, incomplete, not ported, blocked, not checked). */
export function counts(routes: readonly Route[]): Record<string, number> {
	const out: Record<string, number> = {};
	for (const r of routes) out[state(r as never)] = (out[state(r as never)] ?? 0) + 1;
	return out;
}

/** The report so far in plain lines. */
export function render(title: string, s: SoFar, limit = 25): string {
	const later = new Set(s.continuing.map(key));
	const pages = s.routes.filter((r) => !s.others.paths.has(r.route) && !later.has(key(r)));
	const done = pages.filter((r) => !r.infrastructure || r.blocked).length;
	const c = counts(pages);
	const order = ['green', 'red', 'incomplete', 'not ported', 'blocked', 'not checked'];
	const left = s.running.reduce((n, x) => n + x.left.length, 0) + s.waiting.reduce((n, x) => n + x.left.length, 0);
	const groups = causeGroups(s.routes);
	const lines = [
		title,
		`${done} of ${s.total} routes done (${order.filter((k) => c[k]).map((k) => `${c[k]} ${k}`).join(', ') || 'none yet'}); ${s.continuing.length ? `${s.continuing.length} continuing; ` : ''}${s.notFinished.length} not finished; ${left} still to come.`,
		...(s.others.total ? [`Endpoints and redirects (a few HTTP requests each, no browser): ${s.others.done} of ${s.others.total} done.`] : []),
		...(s.first ? [`First wave (one route of each of the biggest template groups, shards ${s.first.shards[0]} to ${s.first.shards.at(-1)}): ${s.first.done} of ${s.first.routes} routes done.`] : []),
		...(s.early ? [`${s.early} of the done routes come from a shard still running: page load, navigation and shared-layout rows are added to them when their shard ends.`] : []),
		...(s.awaitingOwner ? [`${s.awaitingOwner} routes share layout controls whose owning route has no verdict yet; those rows come with it.`] : []),
		'',
		`Red rows by cause, across routes (${groups.length} causes, biggest first):`,
		...(groups.length ? groups.slice(0, limit).map((g) => `  ${g.routes.length} routes, ${g.rows} rows: ${g.cause}  (${g.routes.slice(0, 4).join(', ')}${g.routes.length > 4 ? ', ...' : ''})`) : ['  none yet']),
		...(groups.length > limit ? [`  and ${groups.length - limit} more causes`] : []),
		'',
		...(s.continuing.length ? [`Continuing (${s.continuing.length}): stopped at the time limit with their finished stages kept; a later part checks what is left. Not passed until it ends.`, ...s.continuing.slice(0, limit).map((n) => `  ${label(n)}: ${n.why}`), ...(s.continuing.length > limit ? [`  and ${s.continuing.length - limit} more`] : []), ''] : []),
		`Not finished (${s.notFinished.length}): never counted as passed.`,
		...s.notFinished.slice(0, limit).map((n) => `  ${label(n)}: ${n.why}`),
		...(s.notFinished.length > limit ? [`  and ${s.notFinished.length - limit} more`] : []),
		'',
		...s.engines.flatMap((e) => {
			const name = ENGINE_NAMES[e.engine];
			return [
				`${name}, its own jobs (the behaviour stages in ${name}; Chromium's verdicts never wait for them): ${e.done} of ${e.total} routes done, ${e.red} red in ${name}, ${e.notFinished.length} not finished; ${e.running.reduce((n, x) => n + x.left.length, 0)} routes in ${e.running.length} shards running, ${e.waiting.reduce((n, x) => n + x.left.length, 0)} in ${e.waiting.length} shards waiting for a runner.`,
				...e.notFinished.slice(0, limit).map((n) => `  ${label(n)}: not finished in ${name}: ${n.why}`),
				...(e.notFinished.length > limit ? [`  and ${e.notFinished.length - limit} more`] : []),
				'',
			];
		}),
		`Still running (${s.running.length} shards):`,
		...s.running.map((x) => `  shard ${x.shard}: ${x.left.length} routes left (${x.left.slice(0, 3).join(', ')}${x.left.length > 3 ? ', ...' : ''})${x.others ? `, then ${x.others} endpoints and redirects` : ''}`),
		`Waiting for a runner: ${s.waiting.length} shards, ${s.waiting.reduce((n, x) => n + x.left.length, 0)} routes.`,
	];
	return `${lines.join('\n')}\n`;
}

/** Differences between how two lists of routes group (cause groups and state counts); none when they agree. */
export function compareGroups(a: readonly Route[], b: readonly Route[]): string[] {
	const out: string[] = [];
	const ca = counts(a);
	const cb = counts(b);
	for (const k of new Set([...Object.keys(ca), ...Object.keys(cb)])) if (ca[k] !== cb[k]) out.push(`${k}: ${ca[k] ?? 0} against ${cb[k] ?? 0}`);
	const ga = new Map(causeGroups(a).map((g) => [g.cause, g]));
	const gb = new Map(causeGroups(b).map((g) => [g.cause, g]));
	for (const c of new Set([...ga.keys(), ...gb.keys()])) {
		const x = ga.get(c);
		const y = gb.get(c);
		if (JSON.stringify(x) !== JSON.stringify(y)) out.push(`${c}: ${x ? `${x.routes.length} routes, ${x.rows} rows` : 'absent'} against ${y ? `${y.routes.length} routes, ${y.rows} rows` : 'absent'}`);
	}
	return out;
}

/** What a run uploaded, read from a folder holding its artifacts one folder each (as `gh run download` leaves them). */
export async function readUploaded(dir: string, prefix: string, jobs: Uploaded['jobs'], ended: boolean, engineJobs?: ReadonlyMap<Engine, Uploaded['jobs']>): Promise<Uploaded> {
	const shardsDir = join(dir, `${prefix}check-shards`);
	const shards = new Map<number, Targets>();
	for (const name of existsSync(shardsDir) ? await readdir(shardsDir) : []) {
		const n = /^shard-(\d+)\.json$/.exec(name)?.[1];
		if (n) shards.set(Number(n), JSON.parse(await readFile(join(shardsDir, name), 'utf8')) as Targets);
	}
	const wavesFile = join(shardsDir, 'waves.json');
	const waves = existsSync(wavesFile) ? (JSON.parse(await readFile(wavesFile, 'utf8')) as Waves) : undefined;
	// check-continued, check-continued-2...: each continue round's routes and the shards that continue them.
	const plans = (await readdir(dir)).filter((n) => n === `${prefix}check-continued` || /^check-continued-\d+$/.test(n.slice(prefix.length))).map((n) => join(dir, n, 'continued.json')).filter((f) => existsSync(f));
	const continued = plans.length ? new Map((await Promise.all(plans.map(async (f) => JSON.parse(await readFile(f, 'utf8')) as { shard: number; route: string; from: number }[]))).flat().map((c) => [c.shard, { route: c.route, from: c.from }] as const)) : undefined;
	const own = await uploadedOf(dir, prefix, '');
	const engines = new Map<Engine, EngineUploaded>();
	for (const engine of ENGINES) {
		const files = join(shardsDir, engine);
		if (!existsSync(files)) continue;
		const mine = new Map<number, Targets>();
		for (const name of await readdir(files)) {
			const n = /^shard-(\d+)\.json$/.exec(name)?.[1];
			if (n) mine.set(Number(n), JSON.parse(await readFile(join(files, name), 'utf8')) as Targets);
		}
		const got = await uploadedOf(dir, prefix, `${engine}-`);
		engines.set(engine, { shards: mine, ...got, jobs: engineJobs ? (engineJobs.get(engine) ?? new Map()) : new Map() });
	}
	return {
		shards,
		...(waves ? { waves } : {}),
		...own,
		jobs,
		ended,
		...(engines.size ? { engines } : {}),
		...(continued ? { continued } : {}),
	};
}

/** The final and streamed verdicts of one kind of shard: Chromium's (`check-verdicts-<n>`), or an engine's (`infix` `<engine>-`: `check-<engine>-verdicts-<n>`). */
async function uploadedOf(dir: string, prefix: string, infix: string): Promise<Pick<Uploaded, 'finals' | 'streamed'>> {
	const finals = new Map<number, { routes: Route[]; stopped: { route: string; stages: string[] }[] }>();
	const streamed = new Map<number, { n: number; route: Route }[]>();
	const finalName = `check-${infix}verdicts-`;
	const oneName = `check-${infix}route-`;
	for (const name of await readdir(dir)) {
		if (!name.startsWith(prefix)) continue;
		const rest = name.slice(prefix.length);
		const final = rest.startsWith(finalName) ? /^(\d+)$/.exec(rest.slice(finalName.length)) : null;
		const one = rest.startsWith(oneName) ? /^(\d+)-(\d+)$/.exec(rest.slice(oneName.length)) : null;
		if (final && existsSync(join(dir, name, 'verdicts.json'))) finals.set(Number(final[1]), JSON.parse(await readFile(join(dir, name, 'verdicts.json'), 'utf8')) as { routes: Route[]; stopped: { route: string; stages: string[] }[] });
		else if (one && existsSync(join(dir, name, 'verdict.json'))) {
			const v = JSON.parse(await readFile(join(dir, name, 'verdict.json'), 'utf8')) as { route: string; role?: string; result: Route };
			(streamed.get(Number(one[1])) ?? streamed.set(Number(one[1]), []).get(Number(one[1]))!).push({ n: Number(one[2]), route: { ...v.result, route: v.route, ...(v.role ? { role: v.role } : {}) } });
		}
	}
	return { finals, streamed: new Map([...streamed].map(([n, list]) => [n, list.sort((a, b) => a.n - b.n).map((x) => x.route)])) };
}

/**
 * Each shard's state from the run's jobs. A check or slice-finish job ends its shard; a sliced route's explore and replay jobs
 * only say it is running, since its finish job comes after them. Each job names its shard first in its matrix values.
 */
export function shardJobs(jobs: readonly { readonly name: string; readonly status: string; readonly conclusion?: string | null }[], engine?: Engine): Map<number, { state: ShardState; conclusion?: string }> {
	const by = new Map<number, { state: ShardState; conclusion?: string }>();
	for (const job of jobs) {
		const m = /(?:^|\/ )(check|slice-explore|slice-replay|slice-finish|continue(?:-\d+)?) \((\d+)(?:, ([^)]*))?\)$/.exec(job.name);
		if (!m) continue;
		// An engine's own pass is a check job whose matrix names the engine after its shard: `check (3, firefox)`.
		const theirs = m[1] === 'check' && ENGINES.includes(m[3] as Engine) ? (m[3] as Engine) : undefined;
		if (theirs !== engine) continue;
		const n = Number(m[2]);
		const ends = m[1] === 'check' || m[1] === 'slice-finish' || m[1]!.startsWith('continue');
		const was = by.get(n);
		if (job.status === 'completed' && ends) by.set(n, { state: 'ended', ...(job.conclusion ? { conclusion: job.conclusion } : {}) });
		else if (job.status === 'in_progress' && was?.state !== 'ended') by.set(n, { state: 'running' });
		else if (!was) by.set(n, { state: 'waiting' });
	}
	return by;
}

const gh = async (args: string[]) => (await run('gh', args, { maxBuffer: 256 << 20 })).stdout;

/** Downloads a run's check artifacts not downloaded yet into `dir`: the shard files, every final verdicts artifact, and the streamed verdicts of shards with no final ones. */
async function download(repo: string, id: string, dir: string): Promise<string[]> {
	const names = (await gh(['api', '--paginate', `repos/${repo}/actions/runs/${id}/artifacts?per_page=100`, '--jq', '.artifacts[] | select(.expired | not) | .name'])).split('\n').filter(Boolean);
	const prefixes = names.filter((n) => n.endsWith('check-shards')).map((n) => n.slice(0, -'check-shards'.length));
	const wanted = names.filter((n) => {
		const one = /^(.*)check-((?:firefox-|webkit-)?)route-(\d+)-\d+$/.exec(n);
		// A shard's final verdicts replace what it streamed.
		if (one) return !names.includes(`${one[1]}check-${one[2]}verdicts-${one[3]}`);
		return n.endsWith('check-shards') || /check-continued(-\d+)?$/.test(n) || /check-(?:firefox-|webkit-)?verdicts-\d+$/.test(n);
	});
	await mkdir(dir, { recursive: true });
	// An artifact folder a failed download left empty is downloaded again.
	const missing = wanted.filter((n) => !existsSync(join(dir, n)) || !readdirSync(join(dir, n)).length);
	let next = 0;
	await Promise.all(Array.from({ length: Math.min(8, missing.length) }, async () => {
		while (next < missing.length) {
			const name = missing[next++]!;
			// One artifact that fails to download (expired, or a transient error) leaves its routes still to come, not the report unread.
			await gh(['run', 'download', id, '-R', repo, '-n', name, '-D', join(dir, name)]).catch((error: Error) => console.error(`${name} not downloaded: ${error.message.split('\n')[0]}`));
		}
	}));
	return prefixes;
}

async function report(repo: string, id: string, dir: string): Promise<string> {
	const prefixes = await download(repo, id, dir);
	const info = JSON.parse(await gh(['api', `repos/${repo}/actions/runs/${id}`, '--jq', '{status, conclusion, name, html_url, created_at}'])) as { status: string; conclusion: string | null; name: string; html_url: string; created_at: string };
	const jobs = JSON.parse(`[${(await gh(['api', '--paginate', `repos/${repo}/actions/runs/${id}/jobs?per_page=100`, '--jq', '.jobs[] | {name, status, conclusion}'])).trim().split('\n').filter(Boolean).join(',')}]`) as { name: string; status: string; conclusion: string | null }[];
	const ended = info.status === 'completed';
	if (!prefixes.length) return `${info.name} run ${id} (${info.status}${info.conclusion ? `, ${info.conclusion}` : ''}): no check shards planned yet.\n`;
	const out: string[] = [];
	for (const prefix of prefixes) {
		// Several check calls in one run (a prefix each) share the job names, so their jobs cannot say which shard is whose.
		const byShard = prefixes.length === 1 ? shardJobs(jobs) : new Map();
		const byEngine = new Map(ENGINES.map((e) => [e, prefixes.length === 1 ? shardJobs(jobs, e) : new Map()] as const));
		const minutes = Math.round((Date.now() - Date.parse(info.created_at)) / 60_000);
		out.push(render(`${info.name} run ${id}${prefix ? ` (${prefix})` : ''}, ${info.status}${info.conclusion ? `, ${info.conclusion}` : ''}, ${minutes} min since it was queued: ${info.html_url}`, soFar(await readUploaded(dir, prefix, byShard, ended, byEngine))));
	}
	return out.join('\n');
}

async function main(): Promise<void> {
	const args = process.argv.slice(2);
	const flag = (name: string) => {
		const at = args.indexOf(name);
		return at >= 0 ? args.splice(at, 2)[1] : undefined;
	};
	const repoFlag = flag('--repo');
	const dirFlag = flag('--dir');
	const since = Number(flag('--since') ?? 30);
	const [command, a, b] = args;
	// Only the commands that read a run ask which repository; compare reads a folder.
	const repository = async () => repoFlag ?? process.env.GITHUB_REPOSITORY ?? (await gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'])).trim();
	if (command === 'compare' && a && b) {
		const prefix = (await readdir(a)).find((n) => n.endsWith('check-shards'))?.slice(0, -'check-shards'.length) ?? '';
		const so = soFar(await readUploaded(a, prefix, new Map(), true));
		const merged = ((await readReport(b)).routes ?? []) as unknown as Route[];
		const diff = compareGroups(so.routes, merged);
		console.log(diff.length ? `the report so far groups differently from ${b}:\n${diff.join('\n')}` : `the report so far groups as ${b} does: ${so.routes.length} routes, ${causeGroups(so.routes).length} causes`);
		process.exit(diff.length ? 1 : 0);
	}
	if (command === 'active') {
		const repo = await repository();
		const after = Date.now() - since * 60_000;
		const ids: string[] = [];
		for (const wf of ['check.yml', 'pipeline.yml']) {
			const list = JSON.parse(await gh(['run', 'list', '-R', repo, '--workflow', wf, '-L', '30', '--json', 'databaseId,status,updatedAt'])) as { databaseId: number; status: string; updatedAt: string }[];
			ids.push(...list.filter((r) => r.status !== 'completed' || Date.parse(r.updatedAt) >= after).map((r) => String(r.databaseId)));
		}
		if (!ids.length) console.log(`No check or pipeline run in progress, or ended in the last ${since} minutes.`);
		for (const id of ids) console.log(await report(repo, id, join(dirFlag ?? tmpdir(), `check-report-${id}`)));
		return;
	}
	if (command && /^\d+$/.test(command)) {
		const repo = await repository();
		console.log(await report(repo, command, dirFlag ?? join(tmpdir(), `check-report-${command}`)));
		return;
	}
	console.error('usage: check-report.ts <run id> [--repo <owner/name>] [--dir <dir>] | active [--since <minutes>] | compare <download dir> <merged report.json>');
	process.exit(2);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
