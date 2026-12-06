// The check workflow's two ends: `split <targets.json> <n> <dir> [<earlier report.json>] [--slice-over <seconds>]` deals a
// --write-targets file into n shard files and prints the matrix, a route the earlier run says is longer than --slice-over
// taken out into a shard of its own checked in parts (sliced.json); `merge <dir of report.json files> <out dir> [<shard files dir>]` joins the shards' reports into one
// report.json and a markdown summary (counts, leading causes, every route); `representatives <targets.json> <old origin>
// <out.json>` writes the pages check's template grouping measures page load on, one per group of the whole site;
// `combine <out dir> --part <targets.json> <dir>... [--part ...]` joins runs that each checked part of every route (the
// routes without page load, page load on the representatives) into one result per route; `keep <dir> <out dir>` joins the
// results the shards kept for reuse (check --reuse), dropping any checked more than 30 days ago; `times <.migrate dir>
// <out.json>` writes a shard's route times, however it ended (a route stopped at its deadline as that deadline), for a later run's `split`; `survey-join <site targets.json>
// <out.json> <slice survey.json>...` joins the layout surveys of the site's slices in the site's order. The merged summary also tells the
// original served, the old-side store's counts and the runner time of each part of the check. `busy-join <shard dir> <report.json>`
// adds a `check --only busy` run's busy-CPU lane to a shard checked without it (scripts/check-hosts.ts runs the lane apart).
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { shareLayoutLater } from '../src/check/report-judge.ts';
import { routeState } from '../src/check/route-state.ts';

interface Targets {
	readonly routes: string[];
	readonly endpoints?: string[];
	readonly redirects?: string[];
	readonly unchecked?: unknown[];
}

interface ReportRoute {
	readonly route: string;
	readonly role?: string;
	readonly ok: boolean;
	readonly blocked?: unknown;
	readonly infrastructure?: { readonly message?: string; readonly cause?: string };
	readonly notPorted?: unknown;
	readonly failures?: readonly { readonly dimension: string; readonly check: string; readonly accepted?: unknown }[];
	readonly reused?: { readonly checkedAt: string };
}

export const MAX_SHARDS = 256;
// A shard's estimated time may fill this share of its step's limit: runners differ in speed by about 1.6 times.
export const FIT_SHARE = 0.6;

/**
 * The targets in `wanted` shards, or more when the routes' estimated time would leave one past `fitMs`. With `costs` (each route's time in an earlier run), the longest route goes first to the shard with
 * the least time so far, so no runner is left with the slow pages; a route the earlier run did not time counts as its median.
 * Without, routes are dealt in turn, so pages from one section (and their cost) spread over every runner.
 */
export function split(targets: Targets, wanted: number, costs?: ReadonlyMap<string, number>, fitMs?: number): Targets[] {
	const known = targets.routes.map((r) => costs?.get(r)).filter((ms): ms is number => ms !== undefined).sort((x, y) => x - y);
	// Times for under a quarter of the routes (another site's report, or a run of a few) would pack by guesses; full runs stopped
	// at the step cap time about half of shadcn's 605.
	const trusted = known.length > 0 && known.length * 4 >= targets.routes.length;
	const median = trusted ? known[known.length >> 1]! : 0;
	const cost = (r: string) => costs?.get(r) ?? median;
	const total = trusted ? targets.routes.reduce((sum, r) => sum + cost(r), 0) : 0;
	const n = Math.min(MAX_SHARDS, Math.max(wanted, fitMs && total ? Math.ceil(total / fitMs) : 0));
	const shards = Array.from({ length: n }, () => ({ routes: [] as string[], endpoints: [] as string[], redirects: [] as string[], unchecked: [] as unknown[] }));
	if (trusted) {
		const load = new Array<number>(n).fill(0);
		for (const r of [...targets.routes].sort((x, y) => cost(y) - cost(x) || (x < y ? -1 : 1))) {
			const at = load.indexOf(Math.min(...load));
			shards[at]!.routes.push(r);
			load[at]! += cost(r);
		}
	} else targets.routes.forEach((r, i) => shards[i % n]!.routes.push(r));
	(targets.endpoints ?? []).forEach((r, i) => shards[i % n]!.endpoints.push(r));
	(targets.redirects ?? []).forEach((r, i) => shards[i % n]!.redirects.push(r));
	shards[0]!.unchecked.push(...(targets.unchecked ?? []));
	return shards;
}

const targetsOf = (t: Targets) => [...t.routes, ...(t.endpoints ?? []), ...(t.redirects ?? [])];

/** Every target of a shard that wrote no report (its job timed out, was cancelled or failed), or that its report leaves out, as not checked. */
export function unreported(shards: ReadonlyMap<number, Targets>, reported: ReadonlyMap<number, ReadonlySet<string>>): ReportRoute[] {
	return [...shards].flatMap(([n, t]) => {
		const got = reported.get(n);
		const message = got ? `shard ${n}'s report has no result for this route, so it was not checked` : `shard ${n} wrote no report (its job timed out, was cancelled or failed), so this route was not checked`;
		return targetsOf(t).filter((route) => !got?.has(route)).map((route) => ({ route, ok: false, infrastructure: { cause: 'shard not finished', message } }));
	});
}

/** One result per route from runs that each checked a part of it: green only when every part is, and a route a part's targets name but its reports lack is not checked. */
export function combine(parts: readonly { readonly name: string; readonly targets: Targets; readonly routes: readonly ReportRoute[] }[]): ReportRoute[] {
	const joined = new Map<string, ReportRoute>();
	const add = (r: ReportRoute) => {
		const key = `${r.route}\0${r.role ?? ''}`;
		const was = joined.get(key);
		joined.set(key, was ? { ...was, ok: was.ok && r.ok, blocked: was.blocked ?? r.blocked, infrastructure: was.infrastructure ?? r.infrastructure, notPorted: was.notPorted ?? r.notPorted, failures: [...(was.failures ?? []), ...(r.failures ?? [])] } : r);
	};
	for (const part of parts) {
		const got = new Set(part.routes.map((r) => r.route));
		for (const r of part.routes) add(r);
		for (const route of targetsOf(part.targets)) if (!got.has(route)) add({ route, ok: false, infrastructure: { cause: 'not measured', message: `${part.name} has no result for this route, so it was not checked` } });
	}
	return [...joined.values()];
}

/** Every report.json under a directory, leaving out a merged one. */
export async function reports(dir: string): Promise<{ path: string; routes: ReportRoute[] }[]> {
	const out: { path: string; routes: ReportRoute[] }[] = [];
	const entries = await readdir(dir, { withFileTypes: true });
	const hasReport = entries.some((e) => e.isFile() && e.name === 'report.json');
	for (const entry of entries) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			// A shard stopped before its report (its time ran out, it was cancelled) still has each finished route's result.
			if (entry.name === 'check-progress') {
				if (!hasReport) out.push(...(await finished(path)));
			} else if (entry.name !== 'check-merged') out.push(...(await reports(path)));
		} else if (entry.name === 'report.json') out.push({ path, routes: (await readReport(path)).routes ?? [] });
	}
	return out;
}

/** The results a check wrote route by route as each finished (.migrate/check-progress), as one report. */
async function finished(dir: string): Promise<{ path: string; routes: ReportRoute[] }[]> {
	const routes: ReportRoute[] = [];
	for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
		if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
		// The route as the report would have shown it (accepted differences and automatic rules applied), when the check wrote it.
		const saved = JSON.parse(await readFile(join(entry.parentPath, entry.name), 'utf8')) as { result?: ReportRoute; judged?: ReportRoute };
		const route = saved.judged ?? saved.result;
		if (route) routes.push(route);
	}
	return routes.length ? [{ path: join(dir, 'report.json'), routes }] : [];
}

// A whole site's merged report is larger than one JavaScript string can hold (389 MB of shard reports, run 41715646237).
const ROUTES_OPEN = '{"routes":[';

/** Writes a report one route a line, so its size is bounded by the disk, never by the longest string. */
export async function writeReport(file: string, report: { readonly routes: readonly unknown[] } & Readonly<Record<string, unknown>>): Promise<void> {
	const out = createWriteStream(file);
	const put = (text: string) => new Promise<void>((done, fail) => (out.write(text, (error) => (error ? fail(error) : undefined)) ? done() : out.once('drain', done)));
	await put(`${ROUTES_OPEN}\n`);
	for (const [i, route] of report.routes.entries()) await put(`${JSON.stringify(route)}${i < report.routes.length - 1 ? ',' : ''}\n`);
	await put(']');
	for (const [key, value] of Object.entries(report)) if (key !== 'routes' && value !== undefined) await put(`,${JSON.stringify(key)}:${JSON.stringify(value)}`);
	await put('}\n');
	await new Promise<void>((done, fail) => out.end((error?: Error | null) => (error ? fail(error) : done())));
}

/** Reads a report writeReport wrote line by line, and any other report.json whole. */
export async function readReport(file: string): Promise<{ routes?: ReportRoute[] } & Record<string, unknown>> {
	const lines = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
	const routes: ReportRoute[] = [];
	let first = true;
	let rest: Record<string, unknown> = {};
	for await (const line of lines) {
		if (first) {
			first = false;
			if (line !== ROUTES_OPEN) {
				lines.close();
				return JSON.parse(await readFile(file, 'utf8')) as { routes?: ReportRoute[] };
			}
		} else if (line.startsWith(']')) rest = JSON.parse(`{${line.slice(2, -1)}}`) as Record<string, unknown>;
		else if (line) routes.push(JSON.parse(line.endsWith(',') ? line.slice(0, -1) : line) as ReportRoute);
	}
	return { routes, ...rest };
}

async function write(dir: string, routes: readonly ReportRoute[], data?: Datasets, profile?: ReadonlyMap<string, readonly Part[]>): Promise<void> {
	await mkdir(dir, { recursive: true });
	const { phases: parts } = phases(routes, profile);
	await writeReport(join(dir, 'report.json'), { routes, ...(data ? { datasets: data } : {}), ...(parts.length ? { phases: parts } : {}) });
	const text = summary(routes, data, profile);
	await writeFile(join(dir, 'summary.md'), text);
	console.log(text.split('\n')[0]);
}

type Timed = ReportRoute & { readonly timing?: { readonly ms: number; readonly steps?: readonly { readonly name: string; readonly ms: number }[] } };

/** How long a route took: its timing, or for a route stopped at its deadline, the deadline (it took at least that). */
function tookMs(r: Timed): number | undefined {
	if (r.timing) return r.timing.ms;
	const said = [r.infrastructure?.message, ...(r.failures ?? []).filter((f) => f.check === 'the check of this route').map((f) => (f as { actual?: string }).actual)];
	const s = said.map((m) => /timed out after (\d+) s/.exec(m ?? '')?.[1]).find(Boolean);
	return s ? Number(s) * 1000 : undefined;
}

/** The first of a sliced route's own shard numbers: the joining part of the k-th sliced route reports as shard SLICED_SHARD + k. */
export const SLICED_SHARD = 1000;
/** Slices a route's journeys are replayed in, at most. */
export const MAX_SLICES = 8;

/**
 * Each route's estimated check time from an earlier report: what it took; a route stopped at its deadline, that deadline scaled
 * up to all of its steps; a route whose exploring stopped at its time cap, that time scaled up to all of its journeys.
 */
export function estimatesOf(routes: readonly Timed[]): Map<string, number> {
	return new Map(routes.flatMap((r) => {
		const ms = tookMs(r);
		if (ms === undefined) return [];
		const capped = /after (\d+) of its (\d+) journeys/.exec(r.infrastructure?.cause === 'incomplete' ? (r.infrastructure.message ?? '') : '');
		if (capped && Number(capped[1]) > 0) return [[r.route, (ms * Number(capped[2])) / Number(capped[1])] as const];
		// Stopped at its deadline: it took longer than that, by the steps it had left.
		const stopped = /timed out after \d+ s, steps done (\d+) of (\d+)/.exec(r.infrastructure?.message ?? '');
		return [[r.route, stopped && Number(stopped[1]) > 0 ? (ms * Number(stopped[2])) / Number(stopped[1]) : ms] as const];
	}));
}

/** A sliced route: its own shard number and how many slices its journeys are replayed in. */
export interface SlicedRoute {
	readonly shard: number;
	readonly route: string;
	readonly slices: number;
}

/**
 * The routes an earlier run says take longer than `overMs` (a route's own --timeout), taken out of the shards: each is checked
 * in parts (journey-slices.ts), its journeys replayed in one slice per `overMs` of its estimate, at least 2.
 */
// A route whose estimate comes this close to its timeout is sliced too: one that took 7005 s of 7200 finishes on one runner and stops on a slower one.
const SLICE_MARGIN = 0.75;

export function sliceLong(targets: Targets, estimates: ReadonlyMap<string, number>, overMs: number): { kept: Targets; sliced: SlicedRoute[] } {
	const long = targets.routes.filter((r) => (estimates.get(r) ?? 0) > overMs * SLICE_MARGIN);
	const sliced = long.map((route, k) => ({ shard: SLICED_SHARD + k + 1, route, slices: Math.min(MAX_SLICES, Math.max(2, Math.ceil(estimates.get(route)! / overMs))) }));
	return { kept: { ...targets, routes: targets.routes.filter((r) => !long.includes(r)) }, sliced };
}

/** Each route's check time in earlier runs' reports, newest run first: a route's newest time stands, however its run ended. */
export function costsOf(...newestFirst: readonly (readonly Timed[])[]): Map<string, number> {
	const costs = new Map<string, number>();
	for (const routes of newestFirst)
		for (const r of routes) {
			const ms = costs.has(r.route) ? undefined : tookMs(r);
			if (ms !== undefined) costs.set(r.route, ms);
		}
	return costs;
}

/** Each route's time in a shard's .migrate folder (its report, or the progress files of a shard stopped before one), as a report of routes and timings only. */
export async function routeTimes(dir: string): Promise<{ route: string; timing?: { ms: number }; infrastructure?: { cause?: string; message?: string } }[]> {
	const out: { route: string; timing?: { ms: number }; infrastructure?: { cause?: string; message?: string } }[] = [];
	for (const { routes } of await reports(dir)) {
		for (const r of routes as Timed[]) {
			const ms = tookMs(r);
			if (ms === undefined) continue;
			// How far a stopped or time-capped route got stays with its time, so the next run's estimate scales it up (estimatesOf).
			const why = r.infrastructure ? { infrastructure: { ...(r.infrastructure.cause ? { cause: r.infrastructure.cause } : {}), message: r.infrastructure.message ?? `timed out after ${ms / 1000} s` } } : {};
			out.push(r.timing ? { route: r.route, timing: { ms }, ...why } : { route: r.route, infrastructure: { message: `timed out after ${ms / 1000} s` }, ...why });
		}
	}
	return out;
}

export interface Phase {
	readonly name: string;
	readonly ms: number;
	readonly routes: number;
}

type Part = { readonly name: string; readonly ms: number };

/** A part's name without its counts ("replay 303 journeys old and new" is "replay N journeys old and new"), so parts sum across routes. */
const partName = (name: string) => name.replace(/\d+/g, 'N');

/** Each route's finished parts from the `[profile] <route> <part>: <s> s` lines of every shard's check.txt (MARKLESS_MIGRATE_PROFILE), which a route stopped at its deadline also wrote. */
export async function profiled(dir: string): Promise<Map<string, Part[]>> {
	const parts = new Map<string, Part[]>();
	for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
		if (!entry.isFile() || entry.name !== 'check.txt') continue;
		for (const m of (await readFile(join(entry.parentPath, entry.name), 'utf8')).matchAll(/^\[profile\] (\S+) (.+): ([\d.]+) s$/gm)) (parts.get(m[1]!) ?? parts.set(m[1]!, []).get(m[1]!)!).push({ name: m[2]!, ms: Number(m[3]) * 1000 });
	}
	return parts;
}

/**
 * Every route's time per part of its check, summed: from the shards' profile lines where there are any, else from each
 * finished route's timing. Parts run inside one another and at once ("journeys" holds exploring and the replays; forced
 * states run beside it), so the shares can add up past 100%.
 */
export function phases(routes: readonly ReportRoute[], profile: ReadonlyMap<string, readonly Part[]> = new Map()): { phases: Phase[]; routeMs: number; timed: number } {
	const by = new Map<string, { ms: number; routes: Set<string> }>();
	let routeMs = 0;
	let timed = 0;
	const seen = new Set<string>();
	for (const r of routes as Timed[]) {
		const ms = tookMs(r);
		const steps = profile.get(r.route) ?? r.timing?.steps;
		if (ms === undefined || !steps || seen.has(r.route)) continue;
		if (profile.has(r.route)) seen.add(r.route);
		timed++;
		routeMs += ms;
		for (const step of steps) {
			const name = partName(step.name);
			const p = by.get(name) ?? by.set(name, { ms: 0, routes: new Set() }).get(name)!;
			p.ms += step.ms;
			p.routes.add(`${r.route}\0${r.role ?? ''}`);
		}
	}
	return { phases: [...by].map(([name, p]) => ({ name, ms: p.ms, routes: p.routes.size })).sort((a, b) => b.ms - a.ms || (a.name < b.name ? -1 : 1)), routeMs, timed };
}

export type StoreCounts = Record<'hit' | 'miss' | 'changed' | 'stale-checker', number>;

export interface Datasets {
	/** The original every shard served, by its originalId. */
	readonly original?: string;
	readonly shards: { readonly reported: number; readonly progressOnly: number };
	/** The old-side store's entries over the shards that wrote a report (a shard stopped before its report has no counts). */
	readonly store?: StoreCounts & { readonly shards: number };
}

/** What each shard's report says it read: the old-side store's counts, and how many shards wrote a report or only progress files. */
export async function datasets(dir: string, original?: string): Promise<Datasets> {
	const store: StoreCounts = { hit: 0, miss: 0, changed: 0, 'stale-checker': 0 };
	let counted = 0;
	let reported = 0;
	let progressOnly = 0;
	for (const shard of (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory() && /^check-\d+$/.test(e.name))) {
		const files = await readdir(join(dir, shard.name), { recursive: true, withFileTypes: true });
		const report = files.find((f) => f.isFile() && f.name === 'report.json');
		if (!report) {
			if (files.some((f) => f.isDirectory() && f.name === 'check-progress')) progressOnly++;
			continue;
		}
		reported++;
		const cache = (JSON.parse(await readFile(join(report.parentPath, report.name), 'utf8')) as { cache?: Partial<StoreCounts> }).cache;
		if (!cache) continue;
		counted++;
		for (const k of Object.keys(store) as (keyof StoreCounts)[]) store[k] += cache[k] ?? 0;
	}
	return { ...(original ? { original } : {}), shards: { reported, progressOnly }, ...(counted ? { store: { ...store, shards: counted } } : {}) };
}

const hours = (ms: number) => (ms / 3_600_000).toFixed(1);

/** The merged summary's account of where the runner time went and what data the run read. */
export function accounts(routes: readonly ReportRoute[], data?: Datasets, profile?: ReadonlyMap<string, readonly Part[]>): string[] {
	const { phases: parts, routeMs, timed } = phases(routes, profile);
	const lines: string[] = [];
	if (data) {
		const store = data.store;
		const asked = store ? store.hit + store.miss + store.changed + store['stale-checker'] : 0;
		lines.push(
			'| Data | Count |',
			'|---|---:|',
			...(data.original ? [`| Original (originalId) | \`${data.original.slice(0, 12)}\` |`] : []),
			`| Shards that wrote a report | ${data.shards.reported} |`,
			`| Shards stopped before their report (results from progress files) | ${data.shards.progressOnly} |`,
			`| Routes timed (finished, or stopped at their deadline) | ${timed} of ${routes.length} |`,
			...(store ? [`| Old-side store entries reused (hit) | ${store.hit} of ${asked}, over ${store.shards} shards |`, `| Old-side store entries recorded again: not stored, changed, other checker | ${store.miss}, ${store.changed}, ${store['stale-checker']} |`] : []),
			'',
		);
	}
	if (parts.length)
		lines.push(
			`<details><summary>Time per part of the check: ${hours(routeMs)} runner-hours over ${timed} routes</summary>`,
			'',
			'| Part | Runner-hours | Of route time | Routes |',
			'|---|---:|---:|---:|',
			...parts.map((p) => `| ${p.name.replace(/\|/g, '/')} | ${hours(p.ms)} | ${routeMs ? Math.round((p.ms / routeMs) * 100) : 0}% | ${p.routes} |`),
			'',
			'Parts run inside one another and at once ("journeys" holds exploring and the replays; forced states run beside it), so the shares add up past 100%.',
			'',
			'</details>',
			'',
		);
	return lines;
}

/** Every old-side cache entry under `from` (`.migrate/cache/old` and `.migrate/slow-network` of each shard, and earlier joined ones) copied into `to`. Entries are named by what they hold, so one name is one entry wherever it came from. */
export async function joinOld(from: string, to: string): Promise<number> {
	let n = 0;
	for (const entry of await readdir(from, { recursive: true, withFileTypes: true })) {
		const kind = /(^|\/)(cache\/old|slow-network)$/.exec(entry.parentPath)?.[2];
		if (!entry.isFile() || !kind || entry.name.endsWith('.tmp')) continue;
		await mkdir(join(to, kind), { recursive: true });
		await copyFile(join(entry.parentPath, entry.name), join(to, kind, entry.name));
		n++;
	}
	return n;
}

/**
 * What each shard said it kept against what its artifact holds: a shard whose log says it kept N results for later runs, or
 * recorded old pages not cached yet, but whose artifact has no such entries lost them on the way (an upload that left them out).
 */
export async function lostUploads(dir: string): Promise<string[]> {
	const lost: string[] = [];
	for (const shard of (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory() && /^check-\d+$/.test(e.name))) {
		const files = await readdir(join(dir, shard.name), { recursive: true, withFileTypes: true });
		const log = files.find((f) => f.isFile() && f.name === 'check.txt');
		if (!log) continue;
		const text = await readFile(join(log.parentPath, log.name), 'utf8');
		const count = (re: RegExp) => files.filter((f) => f.isFile() && re.test(f.parentPath)).length;
		const kept = Number(/--reuse: kept (\d+) results/.exec(text)?.[1] ?? 0);
		// What the shard wrote to the old-side cache; a miss it could not cache (a page holding a socket, say) writes nothing.
		const line = /Old side from the cache[^\n]*/.exec(text)?.[0] ?? '';
		const cached = Number(/(\d+) written for later runs/.exec(line)?.[1] ?? /(\d+) not cached yet/.exec(line)?.[1] ?? 0);
		if (kept && !count(/\.migrate\/reuse$/)) lost.push(`${shard.name} kept ${kept} results for later runs, but its artifact has none`);
		if (cached && !count(/\.migrate\/cache\/old$/)) lost.push(`${shard.name} wrote ${cached} old-side cache entries, but its artifact has none`);
	}
	return lost;
}

/** Routes the run did not check to the end: not checked at all, or stopped at --timeout part way. Any of them makes the run red. */
export const unfinished = (routes: readonly ReportRoute[]): ReportRoute[] => routes.filter((r) => (r.infrastructure && !r.blocked) || r.failures?.some((f) => f.check === 'the check of this route'));

const state = (r: ReportRoute) => (r.blocked ? 'blocked' : r.infrastructure ? 'not checked' : r.ok ? 'green' : r.notPorted ? 'not ported' : routeState(r) === 'incomplete' ? 'incomplete' : 'red');
const cause = (f: { dimension: string; check: string }) => `${f.dimension}: ${f.check.replace(/ #\d+/g, '').replace(/\(main.*$/, '').replace(/"[^"]*"/g, '"…"').trim().slice(0, 90)}`;

export function summary(routes: readonly ReportRoute[], data?: Datasets, profile?: ReadonlyMap<string, readonly Part[]>): string {
	const counts = new Map<string, number>();
	const causes = new Map<string, number>();
	const rows: string[] = [];
	for (const r of [...routes].sort((a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0))) {
		const s = state(r);
		counts.set(s, (counts.get(s) ?? 0) + 1);
		const open = (r.failures ?? []).filter((f) => !f.accepted);
		const mine = new Map<string, number>();
		for (const f of open) mine.set(cause(f), (mine.get(cause(f)) ?? 0) + 1);
		for (const k of mine.keys()) causes.set(k, (causes.get(k) ?? 0) + 1);
		const leading = s === 'red' ? [...mine].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} (${v})`).join('; ') : (r.infrastructure?.message ?? '');
		rows.push(`| \`${r.route}\`${r.role ? ` as ${r.role}` : ''} | ${s}${r.reused ? `, reused from ${r.reused.checkedAt.slice(0, 10)}` : ''} | ${leading.replace(/\|/g, '/')} |`);
	}
	const order = ['green', 'red', 'incomplete', 'not ported', 'blocked', 'not checked'];
	const reused = routes.filter((r) => r.reused).length;
	const left = unfinished(routes).length;
	return [
		`${order.filter((s) => counts.get(s)).map((s) => `${counts.get(s)} ${s}`).join(', ')}, of ${routes.length}${reused ? `; ${reused} reused, their HTML and code unchanged since their last check` : ''}`,
		'',
		...accounts(routes, data, profile),
		...(left ? [`**${left} of ${routes.length} routes were not checked to the end (not checked, or incomplete at --timeout), so this run is red.**`, ''] : []),
		'| Routes | Cause |',
		'|---:|---|',
		...[...causes].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `| ${v} | ${k.replace(/\|/g, '/')} |`),
		'',
		'<details><summary>Every route</summary>',
		'',
		'| Route | Result | Leading causes |',
		'|---|---|---|',
		...rows,
		'',
		'</details>',
		'',
	].join('\n');
}

/** Copies every kept result under `from` (in a `.migrate/reuse` folder) into `to`, except those checked over `days` days before `now`. */
export async function joinKept(from: string, to: string, now: Date, days = 30): Promise<number> {
	await mkdir(to, { recursive: true });
	// An entry several folders keep (a shard recorded it again) is the one recorded last.
	const newest = new Map<string, { path: string; at: number }>();
	for (const entry of await readdir(from, { recursive: true, withFileTypes: true })) {
		const dir = entry.parentPath;
		if (!entry.isFile() || !entry.name.endsWith('.json') || !/(^|\/)\.migrate\/reuse$/.test(dir)) continue;
		const path = join(dir, entry.name);
		const { checkedAt } = JSON.parse(await readFile(path, 'utf8')) as { checkedAt?: string };
		const at = checkedAt ? Date.parse(checkedAt) : NaN;
		if (!(now.getTime() - at <= days * 86_400_000)) continue;
		if ((newest.get(entry.name)?.at ?? -Infinity) < at) newest.set(entry.name, { path, at });
	}
	for (const [name, { path }] of newest) await copyFile(path, join(to, name));
	return newest.size;
}

interface Joined extends ReportRoute {
	readonly dimensions?: Readonly<Record<string, string>>;
	readonly state?: string;
	readonly only?: string;
	readonly endpoint?: unknown;
}

const routeKeyOf = (r: { readonly route: string; readonly role?: string }) => `${r.role ?? 'anonymous'}\u0000${r.route}`;

/**
 * A route's result with its busy-CPU lane (`check --only busy`) added, as the whole check would have reported it: the lane's
 * differences join the route's (an open one fails its dimension and the route), and a lane stopped by a failed load or a
 * wall leaves the route not checked to the end. A route its own run did not finish stays as it was.
 */
export function withBusy<R extends Joined>(r: R, busy: Joined): R {
	if (r.infrastructure || r.blocked) return r;
	const added = busy.failures ?? [];
	const stopped = busy.infrastructure || busy.blocked;
	if (!added.length && !stopped) return r;
	const open = added.filter((f) => !f.accepted);
	const dimensions = r.dimensions ? { ...r.dimensions } : undefined;
	if (dimensions) for (const f of open) if (f.dimension in dimensions) dimensions[f.dimension] = 'fail';
	const out = {
		...r,
		failures: [...(r.failures ?? []), ...added],
		...(dimensions ? { dimensions } : {}),
		...(busy.infrastructure ? { infrastructure: busy.infrastructure } : {}),
		...(busy.blocked ? { blocked: busy.blocked } : {}),
		ok: r.ok && open.length === 0 && !stopped,
	} as R;
	return r.state === undefined ? out : ({ ...out, state: routeState(out as never) } as R);
}

/**
 * Joins a busy-CPU lane run's report into a shard's files: its report.json, its route-by-route progress, and the results it
 * kept for reuse (a kept result without its lane would be reused as a whole check, so it gets the lane too, and one whose
 * lane did not finish is dropped). Every page of the shard must be in the lane run's report.
 */
export async function busyJoin(shard: string, busyReport: string): Promise<{ joined: number; routes: number }> {
	const busy = new Map(((await readReport(busyReport)).routes ?? []).map((r) => [routeKeyOf(r), r as Joined]));
	const dir = join(shard, '.migrate');
	const reportPath = join(dir, 'report.json');
	const progressDir = join(dir, 'check-progress');
	const hasReport = await readFile(reportPath).then(() => true, () => false);
	const report = hasReport ? await readReport(reportPath) : undefined;
	const lane = (r: Joined): Joined => {
		const b = busy.get(routeKeyOf(r));
		if (!b && !r.endpoint) throw new Error(`busy-join: ${r.route}${r.role ? ` as ${r.role}` : ''} is in ${shard} but not in ${busyReport}`);
		return b ?? r;
	};
	let joined = 0;
	if (report) {
		const routes = ((report.routes ?? []) as Joined[]).map((r) => {
			const b = lane(r);
			const out = b === r ? r : withBusy(r, b);
			if (out !== r) joined++;
			return out;
		});
		const allOk = routes.every((r) => r.ok);
		await writeReport(reportPath, { ...report, routes, ...('ok' in report ? { ok: report.ok === true && allOk } : {}), ...('checkedOk' in report ? { checkedOk: report.checkedOk === true && allOk } : {}) });
	}
	const files = async (d: string) => (await readdir(d, { recursive: true, withFileTypes: true }).catch(() => [])).filter((e) => e.isFile() && e.name.endsWith('.json')).map((e) => join(e.parentPath, e.name));
	for (const path of await files(progressDir)) {
		const saved = JSON.parse(await readFile(path, 'utf8')) as { result?: Joined; judged?: Joined };
		if (!saved.result) continue;
		const b = lane(saved.result);
		const result = b === saved.result ? saved.result : withBusy(saved.result, b);
		if (!report && result !== saved.result) joined++;
		await writeFile(path, JSON.stringify({ ...saved, result, ...(saved.judged ? { judged: b === saved.result ? saved.judged : withBusy(saved.judged, b) } : {}) }));
	}
	for (const path of await files(join(dir, 'reuse'))) {
		const kept = JSON.parse(await readFile(path, 'utf8')) as { checkedAt: string; result: Joined };
		const b = busy.get(routeKeyOf(kept.result));
		if (!b) continue;
		const result = withBusy(kept.result, b);
		if (result.infrastructure || result.blocked) await rm(path);
		else await writeFile(path, JSON.stringify({ ...kept, result }));
	}
	return { joined, routes: busy.size };
}

async function main(): Promise<void> {
	const [command, a, b, c] = process.argv.slice(2);
	if (command === 'split' && a && b && c) {
		const at = process.argv.indexOf('--slice-over');
		const over = at > 0 ? Number(process.argv[at + 1]) : undefined;
		if (at > 0 && !(over! > 0)) throw new Error(`split: --slice-over takes the seconds a route may take, got ${process.argv[at + 1]}`);
		const fitAt = process.argv.indexOf('--fit');
		const fit = fitAt > 0 ? Number(process.argv[fitAt + 1]) : undefined;
		if (fitAt > 0 && !(fit! > 0)) throw new Error(`split: --fit takes the seconds a shard's check step may take, got ${process.argv[fitAt + 1]}`);
		const flags = new Set([at, at + 1, fitAt, fitAt + 1].filter((i) => i > 0));
		const files = process.argv.slice(6).filter((_, i) => !flags.has(i + 6));
		const earlier = (await Promise.all(files.map((f) => readReport(f).then((r) => r.routes ?? [], () => [] as ReportRoute[])))).filter((r) => r.length);
		const costs = earlier.length ? costsOf(...earlier) : undefined;
		// Slicing reads each route's newest record, newest run first.
		const seen = new Set<string>();
		const newest = earlier.flat().filter((r) => !seen.has(r.route) && seen.add(r.route));
		const targets = JSON.parse(await readFile(a, 'utf8')) as Targets;
		const { kept, sliced } = over ? sliceLong(targets, estimatesOf(newest), over * 1000) : { kept: targets, sliced: [] };
		// A shard left with no routes once the long ones are sliced out checks nothing: its endpoints and redirects go to the first one with routes.
		const dealt = split(kept, Number(b), costs, fit ? fit * 1000 * FIT_SHARE : undefined);
		if (dealt.length > Number(b)) console.error(`${dealt.length} shards, not ${b}: with ${b}, the routes' estimated times would leave a shard past ${FIT_SHARE * 100}% of its ${fit} s step`);
		const shards = dealt.filter((s) => s.routes.length);
		if (shards.length) shards[0] = { ...shards[0]!, endpoints: [...new Set(dealt.flatMap((s) => s.endpoints ?? []))], redirects: [...new Set(dealt.flatMap((s) => s.redirects ?? []))] } as Targets;
		if (costs?.size) console.error(`shards packed by ${costs.size} routes' times in ${earlier.length} earlier runs`);
		for (const r of sliced) console.error(`${r.route} is checked in parts, its journeys in ${r.slices} slices: the earlier runs say it takes ${Math.round(estimatesOf(newest).get(r.route)! / 1000)} s, past three quarters of its ${over} s`);
		await mkdir(c, { recursive: true });
		for (const [i, shard] of shards.entries()) await writeFile(join(c, `shard-${i + 1}.json`), `${JSON.stringify(shard)}\n`);
		for (const r of sliced) await writeFile(join(c, `shard-${r.shard}.json`), `${JSON.stringify({ routes: [r.route], endpoints: [], redirects: [], unchecked: [] })}\n`);
		await writeFile(join(c, 'sliced.json'), `${JSON.stringify(sliced)}\n`);
		console.log(JSON.stringify(shards.map((_, i) => i + 1)));
		return;
	}
	if (command === 'survey-join' && a && b && c) {
		const { joinSurveys, parseLayoutSurvey } = await import('../src/check/layout-survey.ts');
		const files = process.argv.slice(5);
		const parts = await Promise.all(files.map(async (f) => parseLayoutSurvey(await readFile(f, 'utf8'), f)));
		const joined = joinSurveys(parts, (JSON.parse(await readFile(a, 'utf8')) as Targets).routes);
		await writeFile(b, `${JSON.stringify(joined)}\n`);
		console.log(`${joined.roles.map((r) => r.routes.length).join(', ')} surveyed routes from ${files.length} slices`);
		return;
	}
	if (command === 'times' && a && b) {
		const routes = await routeTimes(a);
		await writeFile(b, `${JSON.stringify({ routes })}\n`);
		console.log(`${routes.length} route times`);
		return;
	}
	if (command === 'merge' && a && b) {
		const at = process.argv.indexOf('--original');
		const original = at > 0 ? process.argv[at + 1] : undefined;
		const routes: ReportRoute[] = [];
		const reported = new Map<number, Set<string>>();
		for (const { path, routes: got } of await reports(a)) {
			routes.push(...got);
			const shard = /(?:^|[\/-])check-(\d+)\//.exec(path)?.[1];
			if (shard) reported.set(Number(shard), new Set([...(reported.get(Number(shard)) ?? []), ...got.map((r) => r.route)]));
		}
		if (c && c !== '--original') {
			const shards = new Map<number, Targets>();
			for (const name of await readdir(c)) {
				const n = /^shard-(\d+)\.json$/.exec(name)?.[1];
				if (n) shards.set(Number(n), JSON.parse(await readFile(join(c, name), 'utf8')) as Targets);
			}
			routes.push(...unreported(shards, reported));
		}
		await write(b, shareLayoutLater(routes as unknown as Parameters<typeof shareLayoutLater>[0]) as unknown as ReportRoute[], await datasets(a, original || undefined), await profiled(a));
		return;
	}
	if (command === 'combine' && a) {
		const parts: { name: string; targets: Targets; routes: ReportRoute[] }[] = [];
		const args = process.argv.slice(4);
		for (let i = 0; i < args.length; i++) {
			if (args[i] !== '--part' || !args[i + 1]) throw new Error(`combine: expected --part <targets.json> <dir>..., got ${args[i]}`);
			const targetsPath = args[++i]!;
			const part = { name: `the run(s) for ${targetsPath}`, targets: JSON.parse(await readFile(targetsPath, 'utf8')) as Targets, routes: [] as ReportRoute[] };
			while (args[i + 1] && args[i + 1] !== '--part') for (const r of await reports(args[++i]!)) part.routes.push(...r.routes);
			parts.push(part);
		}
		if (!parts.length) throw new Error('combine: no --part given');
		await write(a, combine(parts));
		return;
	}
	if (command === 'uploaded' && a) {
		const lost = await lostUploads(a);
		for (const l of lost) console.log(l);
		if (lost.length) process.exit(1);
		console.log('every shard uploaded what it kept');
		return;
	}
	if (command === 'join-old' && a && b) {
		console.log(`${await joinOld(a, b)} old-side entries`);
		return;
	}
	if (command === 'gate' && a) {
		const routes = (await readReport(join(a, 'report.json'))).routes ?? [];
		const left = unfinished(routes);
		for (const r of left) console.log(`${r.route}${r.role ? ` as ${r.role}` : ''}: ${r.infrastructure?.message ?? 'incomplete at --timeout'}`);
		console.log(`${left.length} of ${routes.length} routes not checked to the end`);
		if (left.length) process.exit(1);
		return;
	}
	if (command === 'busy-join' && a && b) {
		const { joined, routes } = await busyJoin(a, b);
		console.log(`busy-CPU lane joined: ${joined} routes changed of ${routes}`);
		return;
	}
	if (command === 'keep' && a && b) {
		console.log(`${await joinKept(a, b, new Date())} kept results`);
		return;
	}
	if (command === 'representatives' && a && b && c) {
		const { groupTemplates } = await import('../src/check/templates.ts');
		const { defaultEnv } = await import('../src/check/browser.ts');
		const targets = JSON.parse(await readFile(a, 'utf8')) as Targets;
		const groups = await groupTemplates(defaultEnv(b), targets.routes);
		const chosen = new Set(groups.map((g) => g.representative));
		await writeFile(c, `${JSON.stringify({ routes: targets.routes.filter((r) => chosen.has(r)), endpoints: [], redirects: [], unchecked: [] }, null, '\t')}\n`);
		console.log(`${chosen.size} representatives of ${targets.routes.length} pages`);
		return;
	}
	console.error('usage: check-shards.ts split <targets.json> <n> <dir> [<earlier report.json>, newest run first...] [--slice-over <seconds>] | times <.migrate dir> <out.json> | merge <reports dir> <out dir> [<shard files dir>] [--original <originalId>] | representatives <targets.json> <old origin> <out.json> | combine <out dir> --part <targets.json> <reports dir>... [--part ...] | keep <shards dir> <out dir> | gate <merged dir> | join-old <dir> <out dir> | uploaded <shards dir> | survey-join <site targets.json> <out.json> <slice survey.json>... | busy-join <shard dir> <busy-CPU lane report.json>');
	process.exit(2);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
