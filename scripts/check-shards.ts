// The check workflow's two ends: `split <targets.json> <n> <dir> [<earlier report.json>] [--slice-over <seconds>]` deals a
// --write-targets file into n shard files and prints the matrix, a route the earlier run says is longer than --slice-over
// taken out into a shard of its own checked in parts (sliced.json); `merge <dir of report.json files> <out dir> [<shard files dir>]` joins the shards' reports into one
// report.json and a markdown summary (counts, leading causes, every route); `representatives <targets.json> <old origin>
// <out.json>` writes the pages check's template grouping measures page load on, one per group of the whole site;
// `combine <out dir> --part <targets.json> <dir>... [--part ...]` joins runs that each checked part of every route (the
// routes without page load, page load on the representatives) into one result per route; `keep <dir> <out dir>` joins the
// results the shards kept for reuse (check --reuse), dropping any checked more than 30 days ago; `times <.migrate dir>
// <out.json>` writes a shard's route times, however it ended (a route stopped at its deadline as that deadline), for a later run's `split`; `survey-join <site targets.json>
// <out.json> <slice survey.json>...` joins the layout surveys of the site's slices in the site's order; `groups <out.json>
// <run.ndjson>...` joins the site's template groups from the plan the survey slices recorded, which `split --groups <file> --first-wave
// <seconds> --first-shards <n> [--only-first]` deals the first wave by (dealWaves, waves.json); `verdicts <.migrate dir> <shard
// file> <out.json> [<check.txt>]` writes a shard's routes as the merge reads them, for the report so far (check-report.ts). The merged summary also tells the
// original served, the old-side store's counts and the runner time of each part of the check. `reuse-account <shards dir>
// <merged report.json>` says what the run reused (CLAUDE.md, rule 1): the routes reused whole and, per stage, the rows taken
// back of those the checked routes ran.
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, stat, utimes, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { CONTINUES, latestParts } from '../src/check/continuation.ts';
import { ENGINE_NAMES, ENGINES, foldEngine, type Engine, type EnginePass } from '../src/check/engines.ts';
import { layoutOwners, parseLayoutSurvey, type LayoutSurvey } from '../src/check/layout-survey.ts';
import { shareLayoutLater } from '../src/check/report-judge.ts';
import { routeState } from '../src/check/route-state.ts';
import type { StageTallyLine } from '../src/check/stage-tally.ts';
import type { RouteResult } from '../src/check/types.ts';

interface Targets {
	readonly routes: string[];
	readonly endpoints?: string[];
	readonly redirects?: string[];
	readonly unchecked?: unknown[];
	/** Routes the reuse audit checks in full and compares with their kept result (check-select.ts). */
	readonly audit?: string[];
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
	readonly continued?: { readonly parts: readonly { readonly seconds: number }[] };
	readonly enginePasses?: readonly EnginePass[];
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
	const audit = targets.audit ? new Set(targets.audit) : undefined;
	return audit ? shards.map((s) => ({ ...s, audit: s.routes.filter((r) => audit.has(r)) })) : shards;
}

/** A template group of the site, as check groups pages (src/check/templates.ts): its representative and every member. */
export interface Group {
	readonly representative: string;
	readonly members: readonly string[];
}

/**
 * The order a whole-site check takes its routes in: first one route of every template group, biggest group first (its
 * representative, or when a run checks only some routes, its first member among them), then every other route, the routes
 * of bigger groups first. A route no group holds is a group of its own. Defects repeat across a template's routes, so the
 * first routes checked speak for the most routes.
 */
export function waveOrder(routes: readonly string[], groups: readonly Group[]): { readonly order: string[]; readonly leads: string[] } {
	const wanted = new Set(routes);
	const sizeOf = new Map<string, number>();
	const leadOf = new Map<string, string>();
	for (const g of groups) {
		const mine = [g.representative, ...[...g.members].sort()].filter((r) => wanted.has(r));
		for (const r of mine) {
			sizeOf.set(r, g.members.length);
			leadOf.set(r, mine[0]!);
		}
	}
	const size = (r: string) => sizeOf.get(r) ?? 1;
	const isLead = (r: string) => (leadOf.get(r) ?? r) === r;
	const byPriority = (a: string, b: string) => size(b) - size(a) || (a < b ? -1 : a > b ? 1 : 0);
	const unique = [...wanted];
	const leads = unique.filter(isLead).sort(byPriority);
	return { order: [...leads, ...unique.filter((r) => !isLead(r)).sort(byPriority)], leads };
}

/**
 * The leads with the routes that exercise the shared layout controls of the leads `needing` them (`owners`, from the layout
 * survey) put first, the owner most of them need first: a lead leaves its shared controls to their owner, so a first wave without the owner would
 * report those controls as never exercised (on ui.shadcn.com, /blocks owns the header of 22 of the 26 leads). Only routes
 * the run checks are added; an owner already a lead moves up with them.
 */
export function withOwners(waved: { readonly order: readonly string[]; readonly leads: readonly string[] }, owners: ReadonlyMap<string, readonly string[]>, routes: readonly string[], needing: readonly string[] = waved.leads): { readonly order: string[]; readonly leads: string[] } {
	const checked = new Set(routes);
	const need = new Map<string, number>();
	for (const lead of needing) for (const owner of new Set(owners.get(lead) ?? [])) if (owner !== lead && checked.has(owner)) need.set(owner, (need.get(owner) ?? 0) + 1);
	const first = [...need.keys()].sort((a, b) => need.get(b)! - need.get(a)! || waved.order.indexOf(a) - waved.order.indexOf(b));
	const moved = new Set(first);
	return { order: [...first, ...waved.order.filter((r) => !moved.has(r))], leads: [...first, ...waved.leads.filter((r) => !moved.has(r))] };
}

/** Each route's owners of its shared layout controls other than itself, under every role the survey holds (layoutOwners). */
export function layoutOwnersOf(survey: LayoutSurvey): Map<string, string[]> {
	const out = new Map<string, Set<string>>();
	for (const { routes } of survey.roles) {
		const owners = layoutOwners(routes);
		for (const row of routes) for (const signature of row.layout) {
			const owner = owners.get(signature);
			if (owner && owner !== row.route) (out.get(row.route) ?? out.set(row.route, new Set()).get(row.route)!).add(owner);
		}
	}
	return new Map([...out].map(([route, set]) => [route, [...set]]));
}

/**
 * The first wave's shards: the leads of `waveOrder`, in its order, each into the first of at most `shards` shards whose
 * routes' estimated time stays within `budgetMs`. A lead estimated past the budget on its own is left to the later shards,
 * where it is checked first, so one long page never holds the wave back. With no estimate (`cost` undefined) a lead gets a
 * shard of its own.
 */
export function firstWave(leads: readonly string[], cost: (route: string) => number | undefined, budgetMs: number, shards: number): string[][] {
	const bins: { routes: string[]; ms: number }[] = [];
	for (const lead of leads) {
		const ms = cost(lead);
		if (ms === undefined) {
			if (bins.length < shards) bins.push({ routes: [lead], ms: budgetMs });
			continue;
		}
		if (ms > budgetMs) continue;
		const bin = bins.find((b) => b.ms + ms <= budgetMs) ?? (bins.length < shards ? bins[bins.push({ routes: [], ms: 0 }) - 1] : undefined);
		if (!bin) continue;
		bin.routes.push(lead);
		bin.ms += ms;
	}
	return bins.map((b) => b.routes);
}

/** The waves a check run deals its routes in: written beside the shard files as waves.json, which the report so far reads. */
export interface Waves {
	/** The first wave's shard numbers. */
	readonly first: number[];
	/** Routes in the order the run takes them (waveOrder). */
	readonly order: string[];
	/** The estimated seconds a first-wave shard's routes may take. */
	readonly budgetSeconds: number;
	/** The site's template groups the order was made from. */
	readonly groups: number;
}

/**
 * The shards of a run in waves: the first wave (firstWave over the run's routes), then the rest dealt as `split` deals them,
 * each shard's routes in wave order and the shards ordered by their first route, so a matrix that starts its jobs in order
 * checks the first wave first and then the leads the first wave had no room for. Endpoints and redirects go with the first
 * later shard, or the last first-wave shard when there is no later one. `onlyFirst` leaves out every later shard.
 */
export function dealWaves(targets: Targets, groups: readonly Group[], options: { readonly wanted: number; readonly costs?: ReadonlyMap<string, number>; readonly estimates?: ReadonlyMap<string, number>; readonly fitMs?: number; readonly budgetMs: number; readonly firstShards: number; readonly onlyFirst?: boolean; readonly owners?: ReadonlyMap<string, readonly string[]> }): { shards: Targets[]; waves: Waves } {
	const waved = waveOrder(targets.routes, groups);
	const timed = (r: string) => options.estimates?.get(r) ?? options.costs?.get(r);
	// As split counts a route nobody timed: the median of this run's timed routes, once a quarter of them are timed.
	const known = targets.routes.map(timed).filter((ms): ms is number => ms !== undefined).sort((x, y) => x - y);
	const trusted = known.length > 0 && known.length * 4 >= targets.routes.length;
	const cost = (r: string) => timed(r) ?? (trusted ? known[known.length >> 1] : undefined);
	let first = firstWave(waved.leads, cost, options.budgetMs, options.firstShards);
	// The owners the leads that made the wave need go first, and the wave is dealt again (a lead it then has no room for goes later).
	const { order, leads } = options.owners ? withOwners(waved, options.owners, targets.routes, first.flat()) : waved;
	if (leads !== waved.leads) first = firstWave(leads, cost, options.budgetMs, options.firstShards);
	const at = new Map(order.map((r, i) => [r, i]));
	const inFirst = new Set(first.flat());
	const rest = options.onlyFirst ? [] : split({ routes: targets.routes.filter((r) => !inFirst.has(r)) }, options.wanted, options.costs, options.fitMs).filter((s) => s.routes.length);
	const byOrder = (a: string, b: string) => at.get(a)! - at.get(b)!;
	const later = rest.map((s) => [...s.routes].sort(byOrder)).sort((a, b) => byOrder(a[0]!, b[0]!));
	const shards: Targets[] = [...first, ...later].map((routes) => ({ routes, endpoints: [], redirects: [], unchecked: [] }));
	const extra = options.onlyFirst ? undefined : shards[first.length] ?? shards.at(-1);
	if (extra) Object.assign(extra, { endpoints: [...(targets.endpoints ?? [])], redirects: [...(targets.redirects ?? [])], unchecked: [...(targets.unchecked ?? [])] });
	return { shards, waves: { first: first.map((_, i) => i + 1), order, budgetSeconds: options.budgetMs / 1000, groups: groups.length } };
}

/**
 * The template groups a check made, from the plan event in its observations' run.ndjson (a layout survey writes no report.json,
 * but records its plan as every check does). A file with no plan event is an error, never an empty list: the first wave would
 * be dealt with no groups and nobody told.
 */
export async function planGroups(file: string): Promise<Group[]> {
	for await (const line of createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity })) {
		if (!line) continue;
		const row = JSON.parse(line) as { kind?: string; event?: { kind?: string; groups?: Group[] } };
		if (row.kind === 'event' && row.event?.kind === 'plan') return (row.event.groups ?? []).map((g) => ({ representative: g.representative, members: g.members }));
	}
	throw new Error(`${file} records no plan event: it is not the observations of a check that planned its routes`);
}

/** The template groups the survey slices made, joined: every slice groups the whole site, so they agree. */
export function joinGroups(parts: readonly (readonly Group[])[]): Group[] {
	const by = new Map<string, Group>();
	for (const g of parts.flat()) {
		const was = by.get(g.representative);
		if (was && JSON.stringify([...was.members].sort()) !== JSON.stringify([...g.members].sort())) throw new Error(`the survey slices grouped ${g.representative}'s template differently (${was.members.length} and ${g.members.length} pages): every slice groups the whole site, so they should agree`);
		by.set(g.representative, g);
	}
	return [...by.values()].sort((a, b) => (a.representative < b.representative ? -1 : 1));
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

/** A shard's routes as the merge reads its artifact: its report.json, or for a shard stopped before one, its progress files. */
export async function shardRoutes(migrate: string): Promise<ReportRoute[]> {
	const report = join(migrate, 'report.json');
	if (existsSync(report)) return (await readReport(report)).routes ?? [];
	const progress = join(migrate, 'check-progress');
	return existsSync(progress) ? (await finished(progress)).flatMap((r) => r.routes) : [];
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
	// A route checked in parts took all of them.
	if (r.continued) return r.continued.parts.reduce((n, p) => n + p.seconds, 0) * 1000;
	if (r.timing) return r.timing.ms;
	const said = [r.infrastructure?.message, ...(r.failures ?? []).filter((f) => f.check === 'the check of this route').map((f) => (f as { actual?: string }).actual)];
	const s = said.map((m) => /timed out after (\d+) s/.exec(m ?? '')?.[1]).find(Boolean);
	return s ? Number(s) * 1000 : undefined;
}

/**
 * The first of a continued route's own shard numbers: in continue round r (from 1), the k-th route still continuing runs as
 * shard CONTINUED_SHARD + (r - 1) * CONTINUE_ROUND + k, so a round reads only the verdicts of the round before it.
 */
export const CONTINUED_SHARD = 2000;
export const CONTINUE_ROUND = 100;
/** The shards whose verdicts continue round `round` reads: the check's own shards for round 1, else the round before's. */
export const roundReads = (round: number, shard: number): boolean => (round === 1 ? shard < CONTINUED_SHARD : shard > CONTINUED_SHARD + (round - 2) * CONTINUE_ROUND && shard <= CONTINUED_SHARD + (round - 1) * CONTINUE_ROUND);

/** A route a shard stopped at its limit, continued in a later shard of the same run: that shard's number, and the shard it came from. */
export interface ContinuedRoute {
	readonly shard: number;
	readonly route: string;
	readonly from: number;
}

/** The routes the shards' verdicts (check-verdicts-<n>/verdicts.json under `dir`) report as continuing, each given a later shard of its own. */
export async function continuedRoutes(dir: string, round = 1): Promise<ContinuedRoute[]> {
	const found: { route: string; from: number }[] = [];
	for (const name of (await readdir(dir)).sort()) {
		const from = /check-verdicts-(\d+)$/.exec(name)?.[1];
		const file = join(dir, name, 'verdicts.json');
		if (!from || !existsSync(file) || !roundReads(round, Number(from))) continue;
		const { routes } = JSON.parse(await readFile(file, 'utf8')) as { routes: ReportRoute[] };
		for (const r of routes) if (r.infrastructure?.cause === CONTINUES && !found.some((f) => f.route === r.route)) found.push({ route: r.route, from: Number(from) });
	}
	return found.sort((a, b) => a.from - b.from || (a.route < b.route ? -1 : 1)).map((f, k) => ({ shard: CONTINUED_SHARD + (round - 1) * CONTINUE_ROUND + k + 1, ...f }));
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

/**
 * The routes an earlier run timed past three quarters of `overMs`, each checked in parts. A route the original's dataset holds
 * (`held`) is not: a sliced check observes the original live, so slicing would spend on it the very work the dataset spares.
 */
export function sliceLong(targets: Targets, estimates: ReadonlyMap<string, number>, overMs: number, held: ReadonlySet<string> = new Set()): { kept: Targets; sliced: SlicedRoute[] } {
	const long = targets.routes.filter((r) => !held.has(r) && (estimates.get(r) ?? 0) > overMs * SLICE_MARGIN);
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
	for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) if (entry.isFile() && entry.name === 'check.txt') profileOf(await readFile(join(entry.parentPath, entry.name), 'utf8'), parts);
	return parts;
}

/** The `[profile]` lines of one check log, added to `parts` by route. */
export function profileOf(text: string, parts = new Map<string, Part[]>()): Map<string, Part[]> {
	for (const m of text.matchAll(/^\[profile\] (\S+) (.+): ([\d.]+) s$/gm)) (parts.get(m[1]!) ?? parts.set(m[1]!, []).get(m[1]!)!).push({ name: m[2]!, ms: Number(m[3]) * 1000 });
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
	for (const shard of (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory() && /^check-(?:firefox-|webkit-)?\d+$/.test(e.name))) {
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
	for (const shard of (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory() && /^check-(?:firefox-|webkit-)?\d+$/.test(e.name))) {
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

/** Routes the run did not check to the end: not checked at all, stopped at --timeout part way, or an engine's own pass over it not finished. Any of them makes the run red. */
export const unfinished = (routes: readonly ReportRoute[]): ReportRoute[] => routes.filter((r) => (r.infrastructure && !r.blocked) || r.failures?.some((f) => f.check === 'the check of this route') || r.enginePasses?.some((p) => !p.finished));

/** What one engine's own passes (`check --engine-pass`, jobs of their own) over a run's routes left: each route's result, and why one it was dealt has none. */
export interface EngineResults {
	readonly engine: Engine;
	readonly results: ReadonlyMap<string, RouteResult>;
	readonly missing: ReadonlyMap<string, string>;
}

const routeKey = (r: { readonly route: string; readonly role?: string }) => `${r.route}\0${r.role ?? ''}`;

/**
 * An engine's results from its shards' artifacts (folders `check-<engine>-<n>`, each a report.json or the progress files of a
 * shard stopped before one) and its shard files (`shard-<n>.json`): a route its shard dealt it but reported nothing for is missing, with why.
 */
export async function engineResults(engine: Engine, dir: string, shardFiles?: string): Promise<EngineResults> {
	const results = new Map<string, RouteResult>();
	const reported = new Map<number, Set<string>>();
	for (const { path, routes } of existsSync(dir) ? await reports(dir) : []) {
		const shard = new RegExp(`(?:^|[\\/-])check-${engine}-(\\d+)\\/`).exec(path)?.[1];
		for (const r of routes) {
			results.set(routeKey(r), r as unknown as RouteResult);
			if (shard) reported.set(Number(shard), new Set([...(reported.get(Number(shard)) ?? []), r.route]));
		}
	}
	const missing = new Map<string, string>();
	const name = ENGINE_NAMES[engine];
	for (const file of shardFiles && existsSync(shardFiles) ? await readdir(shardFiles) : []) {
		const n = /^shard-(\d+)\.json$/.exec(file)?.[1];
		if (!n) continue;
		const targets = JSON.parse(await readFile(join(shardFiles!, file), 'utf8')) as Targets;
		const got = reported.get(Number(n));
		for (const route of targets.routes) {
			if (got?.has(route)) continue;
			missing.set(route, got ? `${name} shard ${n}'s report has no result for this route` : `${name} shard ${n} wrote no report (its job timed out, was cancelled or failed), so this route's ${name} pass did not finish`);
		}
	}
	return { engine, results, missing };
}

/** Every route with each engine's own pass folded in (`foldEngine`): a route an engine was dealt and has no result for says so, and is not finished. */
export function foldEngines<R extends ReportRoute>(routes: readonly R[], engines: readonly EngineResults[]): R[] {
	return routes.map((r) => {
		let out = r as unknown as RouteResult;
		for (const e of engines) {
			const pass = e.results.get(routeKey(r));
			// A route the engine was not dealt (an endpoint, a run without engine passes) is left as it is.
			if (pass) out = foldEngine(out, e.engine, pass);
			else if (e.missing.has(r.route)) out = foldEngine(out, e.engine, undefined, e.missing.get(r.route));
		}
		return out as unknown as R;
	});
}

/** Each engine's results under `<dir>/<engine>`, with its shard files under `<shard files>/<engine>`, for the engines the run dealt routes to. */
export async function runEngines(dir: string | undefined, shardFiles: string | undefined): Promise<EngineResults[]> {
	const out: EngineResults[] = [];
	for (const engine of ENGINES) {
		const results = dir ? join(dir, engine) : undefined;
		const files = shardFiles ? join(shardFiles, engine) : undefined;
		if ((results && existsSync(results)) || (files && existsSync(files))) out.push(await engineResults(engine, results ?? '', files));
	}
	return out;
}

export const state = (r: ReportRoute) => (r.blocked ? 'blocked' : r.infrastructure ? 'not checked' : r.ok ? 'green' : r.notPorted ? 'not ported' : routeState(r) === 'incomplete' ? 'incomplete' : 'red');
export const cause = (f: { dimension: string; check: string }) => `${f.dimension}: ${f.check.replace(/ #\d+/g, '').replace(/\(main.*$/, '').replace(/"[^"]*"/g, '"…"').trim().slice(0, 90)}`;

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

/**
 * Joins every shard's `check --reuse` folder under `from` (each a `.migrate/reuse`) into `to`: each route's folder file by
 * file, the newest copy of a file where shards kept it twice, with its time kept (scripts/reuse-store.ts prunes by it), and
 * what each shard fetched from the store, so the store is sent only what the run changed.
 */
export async function joinKept(from: string, to: string): Promise<number> {
	await mkdir(to, { recursive: true });
	const newest = new Map<string, { path: string; at: number }>();
	const pulled: Record<string, Record<string, number>> = {};
	// A route's server answers, kept beside its rows: two parts of one run (a shard that stopped the route at its limit and the
	// later shard that continued it) each wrote the answers their rows read, and the rows of both are kept, so both lists are.
	const answers = new Map<string, Record<string, string>>();
	for (const entry of await readdir(from, { recursive: true, withFileTypes: true })) {
		if (!entry.isFile()) continue;
		const path = join(entry.parentPath, entry.name);
		const at = path.split(`${sep}.migrate${sep}reuse${sep}`);
		if (at.length !== 2) continue;
		if (at[1] === '.pulled.json') {
			for (const [id, files] of Object.entries(JSON.parse(await readFile(path, 'utf8')) as Record<string, Record<string, number>>)) pulled[id] ??= files;
			continue;
		}
		const mtime = (await stat(path)).mtimeMs;
		if (entry.name.startsWith('answers-') && entry.name.endsWith('.json')) answers.set(at[1]!, { ...answers.get(at[1]!), ...(JSON.parse(await readFile(path, 'utf8')) as Record<string, string>) });
		if ((newest.get(at[1]!)?.at ?? -Infinity) < mtime) newest.set(at[1]!, { path, at: mtime });
	}
	for (const [rel, { path, at }] of newest) {
		const dest = join(to, rel);
		await mkdir(dirname(dest), { recursive: true });
		const joined = answers.get(rel);
		if (joined) await writeFile(dest, JSON.stringify(Object.fromEntries(Object.entries(joined).sort(([x], [y]) => (x < y ? -1 : 1)))));
		else await copyFile(path, dest);
		await utimes(dest, new Date(at), new Date(at));
	}
	await writeFile(join(to, '.pulled.json'), JSON.stringify(pulled));
	return new Set([...newest.keys()].map((rel) => rel.split(sep)[0])).size;
}

/** What a check run reused: routes reused whole, and per stage the rows taken back of those its checked routes ran. */
export interface CheckReuseAccount {
	readonly routes: { readonly total: number; readonly whole: number; readonly checked: number; readonly answersChanged: number };
	readonly stages: Readonly<Record<string, { readonly reused: number; readonly total: number }>>;
}

export function checkReuseAccount(routes: readonly { readonly route: string; readonly reused?: unknown }[], tallies: readonly StageTallyLine[]): CheckReuseAccount {
	const stages: Record<string, { reused: number; total: number }> = {};
	// A route a shard checked twice (a retry) counts once, by its last tally.
	const last = new Map(tallies.map((t) => [`${t.route}\0${t.role ?? ''}`, t]));
	for (const t of last.values()) {
		for (const s of t.reused) ((stages[s] ??= { reused: 0, total: 0 }).reused++, stages[s].total++);
		for (const s of t.observed) (stages[s] ??= { reused: 0, total: 0 }).total++;
	}
	return {
		routes: { total: routes.length, whole: routes.filter((r) => r.reused).length, checked: last.size, answersChanged: [...last.values()].filter((t) => !t.usable).length },
		stages: Object.fromEntries(Object.entries(stages).sort(([a], [b]) => (a < b ? -1 : 1))),
	};
}

export function checkAccountLines(account: CheckReuseAccount): string[] {
	const { total, whole, checked, answersChanged } = account.routes;
	const lines = [`check: ${whole} of ${total} routes reused whole (their HTML and code unchanged); ${checked} checked with stage rows kept`];
	if (answersChanged) lines.push(`  ${answersChanged} routes could not read their kept rows: the new app's server answers one of their GETs otherwise now`);
	for (const [stage, s] of Object.entries(account.stages)) lines.push(`  ${stage}: reused ${s.reused} of ${s.total}`);
	return lines;
}

/** Every file called `name` under `dir`. */
async function filesNamed(dir: string, name: string): Promise<string[]> {
	const out: string[] = [];
	for (const entry of await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])) if (entry.isFile() && entry.name === name) out.push(join(entry.parentPath, entry.name));
	return out.sort();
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
		// --groups <template-groups.json> --first-wave <seconds> --first-shards <n> [--only-first]: the first wave, then the rest (dealWaves).
		const groupsAt = process.argv.indexOf('--groups');
		const waveAt = process.argv.indexOf('--first-wave');
		const firstAt = process.argv.indexOf('--first-shards');
		const onlyAt = process.argv.indexOf('--only-first');
		// --survey <layout-survey.json>: the first wave holds the owners of its leads' shared layout controls (withOwners).
		const surveyAt = process.argv.indexOf('--survey');
		const owners = surveyAt > 0 ? layoutOwnersOf(parseLayoutSurvey(await readFile(process.argv[surveyAt + 1]!, 'utf8'), process.argv[surveyAt + 1]!)) : undefined;
		const budget = waveAt > 0 ? Number(process.argv[waveAt + 1]) : undefined;
		const firstShards = firstAt > 0 ? Number(process.argv[firstAt + 1]) : undefined;
		if (groupsAt > 0 && !(budget! > 0 && Number.isInteger(firstShards) && firstShards! > 0)) throw new Error('split: --groups takes --first-wave <seconds a first-wave shard may take> and --first-shards <shards in the first wave>');
		const heldAt = process.argv.indexOf('--held');
		const held = new Set(heldAt > 0 ? (JSON.parse(await readFile(process.argv[heldAt + 1]!, 'utf8')) as { routes: string[] }).routes : []);
		const flags = new Set([at, at + 1, fitAt, fitAt + 1, groupsAt, groupsAt + 1, waveAt, waveAt + 1, firstAt, firstAt + 1, onlyAt, heldAt, heldAt + 1, surveyAt, surveyAt + 1].filter((i) => i > 0));
		const files = process.argv.slice(6).filter((_, i) => !flags.has(i + 6));
		const earlier = (await Promise.all(files.map((f) => readReport(f).then((r) => r.routes ?? [], () => [] as ReportRoute[])))).filter((r) => r.length);
		const costs = earlier.length ? costsOf(...earlier) : undefined;
		// Slicing reads each route's newest record, newest run first.
		const seen = new Set<string>();
		const newest = earlier.flat().filter((r) => !seen.has(r.route) && seen.add(r.route));
		const targets = JSON.parse(await readFile(a, 'utf8')) as Targets;
		const { kept, sliced } = over ? sliceLong(targets, estimatesOf(newest), over * 1000, held) : { kept: targets, sliced: [] };
		const fitMs = fit ? fit * 1000 * FIT_SHARE : undefined;
		let shards: Targets[];
		let waves: Waves = { first: [], order: [...kept.routes], budgetSeconds: 0, groups: 0 };
		if (groupsAt > 0) {
			const groups = (JSON.parse(await readFile(process.argv[groupsAt + 1]!, 'utf8')) as { groups: Group[] }).groups;
			// Each route's newest time scaled up to the steps a stopped route had left: the first wave's shards must end in time.
			({ shards, waves } = dealWaves(kept, groups, { wanted: Number(b), ...(costs ? { costs, estimates: estimatesOf(newest) } : {}), ...(fitMs ? { fitMs } : {}), budgetMs: budget! * 1000, firstShards: firstShards!, onlyFirst: onlyAt > 0, ...(owners ? { owners } : {}) }));
			const leads = waveOrder(kept.routes, groups).leads.length;
			console.error(`first wave: ${waves.first.length} shards holding ${waves.first.reduce((n, s) => n + shards[s - 1]!.routes.length, 0)} of the ${leads} routes that lead a template group (${groups.length} groups of more than one page), each shard estimated within ${budget} s; ${onlyAt > 0 ? 'no later shards (--only-first)' : `then ${shards.length - waves.first.length} more shards`}`);
		} else {
			// A shard left with no routes once the long ones are sliced out checks nothing: its endpoints and redirects go to the first one with routes.
			const dealt = split(kept, Number(b), costs, fitMs);
			if (dealt.length > Number(b)) console.error(`${dealt.length} shards, not ${b}: with ${b}, the routes' estimated times would leave a shard past ${FIT_SHARE * 100}% of its ${fit} s step`);
			shards = dealt.filter((s) => s.routes.length);
			if (shards.length) shards[0] = { ...shards[0]!, endpoints: [...new Set(dealt.flatMap((s) => s.endpoints ?? []))], redirects: [...new Set(dealt.flatMap((s) => s.redirects ?? []))] } as Targets;
		}
		if (costs?.size) console.error(`shards packed by ${costs.size} routes' times in ${earlier.length} earlier runs`);
		// A first-wave-only run checks none of the long routes: none fits a first-wave shard.
		const slicedNow = onlyAt > 0 ? [] : sliced;
		for (const r of slicedNow) console.error(`${r.route} is checked in parts, its journeys in ${r.slices} slices: the earlier runs say it takes ${Math.round(estimatesOf(newest).get(r.route)! / 1000)} s, past three quarters of its ${over} s`);
		await mkdir(c, { recursive: true });
		for (const [i, shard] of shards.entries()) await writeFile(join(c, `shard-${i + 1}.json`), `${JSON.stringify(shard)}\n`);
		for (const r of slicedNow) await writeFile(join(c, `shard-${r.shard}.json`), `${JSON.stringify({ routes: [r.route], endpoints: [], redirects: [], unchecked: [] })}\n`);
		await writeFile(join(c, 'sliced.json'), `${JSON.stringify(slicedNow)}\n`);
		// The pages this run checks (its shards' and its sliced routes), which each engine's own passes are dealt from: a first-wave-only run's are its leads alone.
		await writeFile(join(c, 'pages.json'), `${JSON.stringify({ routes: [...shards.flatMap((s) => s.routes), ...slicedNow.map((r) => r.route)], endpoints: [], redirects: [], unchecked: [] })}\n`);
		await writeFile(join(c, 'waves.json'), `${JSON.stringify(waves)}\n`);
		console.log(JSON.stringify(shards.map((_, i) => i + 1)));
		return;
	}
	if (command === 'groups' && a) {
		// groups <out.json> <run.ndjson>...: the site's template groups, from the plan event each survey slice's check recorded in its observations.
		const parts = await Promise.all(process.argv.slice(4).map((f) => planGroups(f)));
		const groups = joinGroups(parts).filter((g) => g.members.length > 1);
		await writeFile(a, `${JSON.stringify({ groups })}\n`);
		console.log(`${groups.length} template groups of more than one page, holding ${groups.reduce((n, g) => n + g.members.length, 0)} pages`);
		return;
	}
	if (command === 'groups-join' && a) {
		// groups-join <out.json> <template-groups.json>...: the slices' groups (written by `groups`) as one list.
		const parts = await Promise.all(process.argv.slice(4).map(async (f) => (JSON.parse(await readFile(f, 'utf8')) as { groups: Group[] }).groups));
		if (!parts.length) throw new Error('groups-join: no template groups files: every survey slice writes one');
		const groups = joinGroups(parts);
		await writeFile(a, `${JSON.stringify({ groups })}\n`);
		console.log(`${groups.length} template groups of more than one page from ${parts.length} survey slices`);
		return;
	}
	if (command === 'verdicts' && a && b && c) {
		// verdicts <.migrate dir> <shard targets.json> <out.json> [<check.txt>]: the shard's routes as the merge reads them, and how far each route without a result got.
		const routes = await shardRoutes(a);
		const shard = JSON.parse(await readFile(b, 'utf8')) as Targets;
		const stages = profileOf(process.argv[6] ? await readFile(process.argv[6], 'utf8').catch(() => '') : '');
		const got = new Set(routes.map((r) => r.route));
		const stopped = targetsOf(shard).filter((r) => !got.has(r)).map((route) => ({ route, stages: (stages.get(route) ?? []).map((p) => p.name) }));
		await writeFile(c, `${JSON.stringify({ routes, stopped })}\n`);
		console.log(`${routes.length} routes with a result, ${stopped.length} without`);
		return;
	}
	if (command === 'continuing' && a) {
		// continuing <.migrate dir>: how many of the check's routes stopped at their limit with work kept, for a later part to continue.
		console.log((await shardRoutes(a)).filter((r) => r.infrastructure?.cause === CONTINUES).length);
		return;
	}
	if (command === 'continue-plan' && a && b) {
		// continue-plan <dir of check-verdicts-<n> artifacts> <out dir> [--round <r>]: each route a shard stopped at its limit with
		// work kept (round 1: the check's shards; round r: round r - 1's), as a shard file of its own (shard-<n>.json), the list
		// (continued.json), and the matrix of later shards that continue them.
		const at = process.argv.indexOf('--round');
		const round = at > 0 ? Number(process.argv[at + 1]) : 1;
		if (!(Number.isInteger(round) && round >= 1)) throw new Error(`continue-plan: --round takes a round from 1, got ${process.argv[at + 1]}`);
		const continued = await continuedRoutes(a, round);
		await mkdir(b, { recursive: true });
		for (const r of continued) await writeFile(join(b, `shard-${r.shard}.json`), `${JSON.stringify({ routes: [r.route], endpoints: [], redirects: [], unchecked: [] })}\n`);
		await writeFile(join(b, 'continued.json'), `${JSON.stringify(continued)}\n`);
		for (const r of continued) console.error(`${r.route}: stopped at its limit in shard ${r.from}, continues in shard ${r.shard}`);
		console.log(JSON.stringify(continued.map((r) => ({ shard: r.shard, from: r.from }))));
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
		// --engines <dir>: each engine's own passes, `<dir>/<engine>/check-<engine>-<n>/`, folded into the routes (their shard files under `<shard files dir>/<engine>`).
		const enginesAt = process.argv.indexOf('--engines');
		const engines = await runEngines(enginesAt > 0 ? process.argv[enginesAt + 1] : undefined, c && !c.startsWith('--') ? c : undefined);
		const routes: ReportRoute[] = [];
		const reported = new Map<number, Set<string>>();
		for (const { path, routes: got } of await reports(a)) {
			routes.push(...got);
			const shard = /(?:^|[\/-])check-(\d+)\//.exec(path)?.[1];
			if (shard) reported.set(Number(shard), new Set([...(reported.get(Number(shard)) ?? []), ...got.map((r) => r.route)]));
		}
		// A route a later shard continued has that shard's result, the one with a verdict, in place of the part that stopped.
		routes.splice(0, routes.length, ...latestParts(routes));
		if (c && !c.startsWith('--')) {
			const shards = new Map<number, Targets>();
			for (const name of await readdir(c)) {
				const n = /^shard-(\d+)\.json$/.exec(name)?.[1];
				if (n) shards.set(Number(n), JSON.parse(await readFile(join(c, name), 'utf8')) as Targets);
			}
			routes.push(...unreported(shards, reported));
		}
		const shared = shareLayoutLater(routes as unknown as Parameters<typeof shareLayoutLater>[0]) as unknown as ReportRoute[];
		await write(b, foldEngines(shared, engines), await datasets(a, original || undefined), await profiled(a));
		for (const e of engines) console.log(`${ENGINE_NAMES[e.engine]}: ${e.results.size} routes passed over, ${e.missing.size} without a result`);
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
	if (command === 'reuse-account' && a && b) {
		const tallies: StageTallyLine[] = [];
		for (const f of await filesNamed(a, 'stage-reuse.jsonl')) for (const line of (await readFile(f, 'utf8')).split('\n')) if (line.trim()) tallies.push(JSON.parse(line) as StageTallyLine);
		for (const line of checkAccountLines(checkReuseAccount((await readReport(b)).routes ?? [], tallies))) console.log(line);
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
	if (command === 'keep' && a && b) {
		console.log(`${await joinKept(a, b)} routes kept`);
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
	console.error('usage: check-shards.ts split <targets.json> <n> <dir> [<earlier report.json>, newest run first...] [--slice-over <seconds>] [--held <routes.json>] | times <.migrate dir> <out.json> | merge <reports dir> <out dir> [<shard files dir>] [--original <originalId>] | representatives <targets.json> <old origin> <out.json> | combine <out dir> --part <targets.json> <reports dir>... [--part ...] | keep <shards dir> <out dir> | gate <merged dir> | join-old <dir> <out dir> | uploaded <shards dir> | survey-join <site targets.json> <out.json> <slice survey.json>...');
	process.exit(2);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
