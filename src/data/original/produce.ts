// The producers of the original's tables: each observes the frozen old site alone, with nothing of a port in the room, and
// returns rows. What a row holds is what the check's old half held, so the judges read either the same way.
import type { Browser } from 'playwright';
import { PNG } from 'pngjs';
import { storedAnswers, tagHeaders, type SideEnv, type StoredAnswer } from '../../check/browser.ts';
import { captureRoute, captureRouteHttp, pageLoads, thirdPartyLoads } from '../../check/capture.ts';
import { observeOldParity, type ParityOriginal } from '../../check/control-parity.ts';
import type { Motion, Use } from '../../check/control-parity-compare.ts';
import { isPage } from '../../check/endpoints.ts';
import { request } from '../../check/http.ts';
import { themed } from '../../check/journeys-compare.ts';
import { explore, replayAll, replayDestructive, type Exploration, type ExploreOptions, type Journey, type Run } from '../../check/journeys.ts';
import { probesRequest } from '../../check/probes-compare.ts';
import { observeOldProbes, probesAsked, sequenceId, type OldScan, type OldSequence } from '../../check/probes.ts';
import type { ProbeControl } from '../../check/probe-page.ts';
import type { Sequence } from '../../check/probes-compare.ts';
import { arrivalJourneys, recordedJourneys } from '../../check/route-judge.ts';
import { stateNoise, type ForcedStatesRow } from '../../check/states-compare.ts';
import { observeOldStates } from '../../check/states.ts';
import { observeOldMenus, type MenusOld } from '../../check/menus.ts';
import { observeOldShortcuts, type OldShortcuts } from '../../check/shortcuts.ts';
import { observeOldTouch, type OldTaps } from '../../check/touch.ts';
import { tappedControls, TOUCH_PROFILES, type TouchProfileName } from '../../check/touch-compare.ts';
import { discoverStates, parseRules } from '../../check/stylesheet.ts';
import type { HttpCapture, RouteCapture, Viewport } from '../../check/types.ts';
import { digest } from '../codec.ts';
import { keys, menusKey, parityKey, probesKey, SAMPLES, shortcutsKey, SITE_TABLES, statesKey, TABLES, touchKey, type ReplayMode, type Table } from './dataset.ts';
import type { DatasetWriter } from './store.ts';

export interface RouteRow {
	readonly kind: 'page' | 'endpoint' | 'redirect';
	readonly status: number;
	readonly contentType: string;
	readonly chain: HttpCapture['chain'];
	/** The route's observations are that moment's data (a live socket, journeys that talked to a server): a check observes them on every run. */
	readonly live?: { readonly loads?: true; readonly journeys?: true };
}

export interface ServedRow {
	readonly http: HttpCapture;
	readonly html: Buffer;
}

/** What a route is to the old server, by plain HTTP: a page, an endpoint, or a redirect off its own origin. */
export async function observeRoute(env: SideEnv, route: string): Promise<{ readonly route: Omit<RouteRow, 'live'>; readonly served?: ServedRow }> {
	const http = await captureRouteHttp(env, route, tagHeaders(env));
	const last = http.chain.at(-1)!;
	const offsite = http.chain.length > 1 && new URL(last.url, env.origin).origin !== new URL(env.origin).origin;
	const kind = offsite ? 'redirect' : isPage(http.contentType ?? '') ? 'page' : 'endpoint';
	const row = { kind, status: http.status, contentType: http.contentType ?? '', chain: http.chain } as const;
	if (kind !== 'page') return { route: row };
	const response = await request(new URL(last.url, env.origin), { headers: tagHeaders(env) });
	return { route: row, served: { http, html: Buffer.from(await response.arrayBuffer()) } };
}

export interface LoadsRow {
	readonly samples: readonly RouteCapture[];
	/** Every URL the samples' pages loaded. */
	readonly loads: readonly string[];
	readonly answers: readonly StoredAnswer[];
}

/** The route loaded three times, one after another, so time-based noise (clocks, counters) shows across them. */
export async function observeLoads(browser: Browser, env: SideEnv, route: string, viewports: readonly Viewport[]): Promise<LoadsRow> {
	const samples: RouteCapture[] = [];
	for (let i = 0; i < SAMPLES.loads; i++) samples.push(await captureRoute(browser, env.origin, route, viewports, env));
	const pages = samples.flatMap((s) => Object.values(s.pages));
	const loads = [...new Set(pages.flatMap((p) => pageLoads.get(p) ?? []))];
	const answers = await storedAnswers([...new Set(pages.flatMap((p) => thirdPartyLoads.get(p) ?? []))]);
	return { samples, loads, answers };
}

/** The states the old stylesheets style, forced on the first viewport as a check forces them, with the noise of the loads produced beside them. */
export async function observeForcedStates(browser: Browser, env: SideEnv, route: string, viewport: Viewport, samples: readonly RouteCapture[]): Promise<ForcedStatesRow> {
	const sources = samples[0]!.pages[viewport.name]?.stylesheets ?? [];
	const states = discoverStates(sources);
	const old = states.length ? await observeOldStates({ browser, env, route, viewport, states, rules: parseRules(sources) }) : { viewport: viewport.name, base1: [], states: [] };
	return { ...old, sources: digest(sources), noise: stateNoise(samples, viewport.name) };
}

export async function writeForcedStates(writer: DatasetWriter, path: string, row: ForcedStatesRow): Promise<void> {
	await writer.add('forced_states', statesKey(path, row.viewport), path, row);
}

/** A route's control_parity row: the original's half, or why it could not be observed (a check then observes the stage live, as it would). */
export type ParityStored = ParityOriginal | { readonly failed: string };

/**
 * The original's half of control parity on the first viewport, as a check's stage asks it with its default settings; its
 * pop-up places in WebKit too when `webkit` is given, whether or not a check asks for them (a check without WebKit reads the rest).
 */
export async function observeParity(browser: Browser, env: SideEnv, route: string, viewport: Viewport, webkit?: Browser): Promise<ParityStored> {
	try {
		return await observeOldParity(browser, env, route, viewport, webkit ? { webkit } : {});
	} catch (error) {
		return { failed: (error as Error).message.split('\n')[0]!.slice(0, 300) };
	}
}

// A filmed use's frames as PNG files: the codec keeps no class instance.
const packMotion = (m: Motion) => ({ ...m, frames: m.frames.map((f) => PNG.sync.write(f)) });
const packUse = (u: Use) => ({ ...u, ...(u.motion ? { motion: packMotion(u.motion) } : {}), ...(u.close?.motion ? { close: { ...u.close, motion: packMotion(u.close.motion) } } : {}) });

export async function writeParity(writer: DatasetWriter, path: string, viewport: string, row: ParityStored): Promise<void> {
	await writer.add('control_parity', parityKey(path, viewport), path, 'failed' in row ? row : { ...row, uses: Object.fromEntries(Object.entries(row.uses).map(([k, u]) => [k, packUse(u)])) });
}

export async function writeShortcuts(writer: DatasetWriter, path: string, row: OldShortcuts): Promise<void> {
	await writer.add('shortcuts', shortcutsKey(path, row.viewport), path, row);
}

export interface JourneysOriginal {
	readonly explored: Exploration;
	/** Every replay of the original, by mode: `plain[0]` is what exploring recorded. */
	readonly replays: Readonly<Record<ReplayMode, readonly Run[]>>;
	/** The journeys after arriving from `explored.arrival.entry`, as the judge builds them. */
	readonly arrival: readonly Journey[];
}

/** Explores the route, then replays its journeys: plain three times, the session-ending ones and the dark-mode and arrival runs twice. */
export async function observeJourneys(browser: Browser, env: SideEnv, route: string, viewport: Viewport, options: ExploreOptions): Promise<JourneysOriginal> {
	const explored = await explore(browser, env, route, viewport, options);
	const plain = explored.journeys;
	const runs: Run[] = [plain.map((j) => j.expected)];
	for (let i = 1; i < SAMPLES.plain; i++) runs.push(await replayAll(browser, env, route, viewport, plain));
	const risky = explored.deferred.map((d) => d.journey);
	const riskyRuns: Run[] = [];
	// Sent, a delete cannot be done twice; held back, it can, and a second run shows what varies.
	if (risky.length) {
		riskyRuns.push(await replayDestructive(browser, env, route, viewport, risky));
		riskyRuns.push(env.sendWrites ? riskyRuns[0]! : await replayDestructive(browser, env, route, viewport, risky));
	}
	const dark = themed(plain);
	const darkEnv: SideEnv = { ...env, colorScheme: 'dark' };
	const darkRuns: Run[] = [];
	if (dark.length) for (let i = 0; i < SAMPLES.dark; i++) darkRuns.push(await replayAll(browser, darkEnv, route, viewport, dark));
	const arrival = explored.arrival ? arrivalJourneys(plain, explored.arrival) : [];
	const arrivalRuns: Run[] = [];
	if (arrival.length) for (let i = 0; i < SAMPLES.arrival; i++) arrivalRuns.push(await replayAll(browser, env, route, viewport, arrival));
	return { explored, replays: { plain: runs, risky: riskyRuns, dark: darkRuns, arrival: arrivalRuns }, arrival };
}

/** The old half of a route's probes, under what a check of the route asks of them; a route the old site could not be probed on keeps why, and a check probes it live. */
export type ProbesOriginal = { readonly viewport: string; readonly asked: ReturnType<typeof probesAsked> } & ({ readonly scan: OldScan; readonly sequences: readonly { readonly control: ProbeControl; readonly sequence: Sequence; readonly runs: OldSequence }[] } | { readonly failed: string });

/** The probes' old half, asked what a check asks after these journeys: their notifiers and the steps that reach a hidden control. */
export async function observeOriginalProbes(browser: Browser, env: SideEnv, route: string, viewport: Viewport, journeys: Pick<JourneysOriginal, 'explored' | 'replays'>): Promise<ProbesOriginal> {
	const { notify, prefixes = [] } = probesRequest(recordedJourneys(journeys.explored, journeys.replays.risky[0] ?? []), journeys.explored.elements);
	const asked = probesAsked(notify, prefixes, env);
	try {
		return { viewport: viewport.name, asked, ...(await observeOldProbes(browser, env, route, viewport, notify, prefixes)) };
	} catch (error) {
		return { viewport: viewport.name, asked, failed: (error as Error).message.split('\n')[0]! };
	}
}

export async function writeProbes(writer: DatasetWriter, path: string, row: ProbesOriginal): Promise<void> {
	if ('failed' in row) return writer.add('probes', probesKey(path, row.viewport, row.asked), path, { failed: row.failed });
	await writer.add('probes', probesKey(path, row.viewport, row.asked), path, row.scan);
	for (const s of row.sequences) await writer.add('probes', probesKey(path, row.viewport, row.asked, sequenceId(s.control, s.sequence)), path, s.runs);
}

/** Whether the original's journeys made no request to an app and wrote nothing: what they did is the page's own code, the same every run. */
export function clientOnly(journeys: Pick<JourneysOriginal, 'replays'>): boolean {
	return Object.values(journeys.replays).every((runs) => runs.every((run) => run.every((steps) => steps.every((step) => !step.requests.length && !step.writes?.length && !step.door))));
}

/** A journey as the journeys table keeps it: its steps and how it was recorded, without the run that exploring recorded (a replay row). */
const journeyRow = (j: Exploration['journeys'][number]) => {
	const { expected: _expected, ...rest } = j;
	return rest;
};

export interface TouchOriginal {
	readonly profile: TouchProfileName;
	readonly controls: readonly OldTaps[];
}

/**
 * The controls a check taps, chosen from the produced journeys as the judge chooses them, each tapped on OLD once per phone:
 * a check's first pass on OLD, which decides whether rounds of both sides in turn are needed (those are always live). A phone whose browser is not given is not recorded.
 */
export async function observeTouchOriginal(browsers: { readonly chromium: Browser; readonly webkit?: Browser }, env: SideEnv, route: string, journeys: Pick<JourneysOriginal, 'explored' | 'replays'>): Promise<TouchOriginal[]> {
	const oldRisky = journeys.replays.risky[0] ?? [];
	const controls = tappedControls([...journeys.explored.journeys, ...journeys.explored.deferred.map((d, i) => ({ ...d.journey, expected: oldRisky[i]! }))]);
	if (!controls.length) return [];
	return observeOldTouch(browsers, env, route, controls, { profiles: TOUCH_PROFILES.filter((p) => p.engine === 'chromium' || browsers.webkit).map((p) => p.name) });
}

export async function writeTouch(writer: DatasetWriter, path: string, rows: readonly TouchOriginal[]): Promise<void> {
	for (const { profile, controls } of rows) for (const c of controls) await writer.add('touch', touchKey(path, profile, c.targets), path, c);
}

export async function writeMenus(writer: DatasetWriter, path: string, rows: readonly MenusOld[]): Promise<void> {
	for (const row of rows) await writer.add('menus', menusKey(path, row.viewport), path, row);
}

export interface ProduceRouteOptions {
	readonly viewports: readonly Viewport[];
	readonly explore: ExploreOptions;
	/** The tables to produce (whole groups, dataset.ts producedWith); every table when left out. */
	readonly tables?: ReadonlySet<Table>;
	/** The recording a table production reads the inputs it does not produce from. */
	readonly upstream?: UpstreamRoute;
	/** WebKit, for control parity's pop-up places there and the iPhone's taps; without it a check observes those old uses and taps live. */
	readonly webkit?: Browser;
}

/** A route's rows of the recording a table production reads, only of the tables its producers declare (dataset.ts INPUTS). */
export interface UpstreamRoute {
	readonly loads: () => LoadsRow;
	readonly replays: () => JourneysOriginal['replays'];
	/** The journeys' exploration and replays, which the probes are asked from. */
	readonly journeys: () => Pick<JourneysOriginal, 'explored' | 'replays'>;
	/** The digest of the route's rows of an input table in the recording, which the produced group names as what it read. */
	readonly digest: (table: Table) => string | undefined;
}

/** One page route's observations of the original, before they are rows: those of the tables produced, and what they read. */
export interface RouteObservation {
	readonly route: Omit<RouteRow, 'live'>;
	readonly served: ServedRow;
	readonly viewports: readonly string[];
	readonly loads: LoadsRow;
	readonly states?: ForcedStatesRow;
	readonly journeys?: JourneysOriginal;
	readonly parity?: ParityStored;
	readonly touch?: readonly TouchOriginal[];
	readonly menus?: readonly MenusOld[];
	readonly shortcuts?: OldShortcuts;
	/** Whether the journeys the routes row is written beside made no request and wrote nothing (clientOnly). */
	readonly clientOnly?: boolean;
	/** The tables produced; every table when left out. */
	readonly tables?: ReadonlySet<Table>;
}

/** A route's observations with the old half of its probes, which writeObserved writes beside the rest. */
export interface ObservedRoute extends RouteObservation {
	readonly probes?: ProbesOriginal;
}

const producing = (tables: ReadonlySet<Table> | undefined, t: Table) => !tables || tables.has(t);

/** Observes the tables of one route asked for, reading the loads and replays they need from the recording when they are not produced; an endpoint or a redirect has its routes row alone. */
export async function observeOriginal(browser: Browser, env: SideEnv, route: string, options: ProduceRouteOptions): Promise<ObservedRoute | Omit<RouteRow, 'live'>> {
	const want = (t: Table) => producing(options.tables, t);
	const upstream = () => {
		if (!options.upstream) throw new Error(`${route}: a table production reads the tables it does not produce from a recording, and none was given`);
		return options.upstream;
	};
	const seen = await observeRoute(env, route);
	if (!seen.served) return seen.route;
	const loads = want('loads') ? await observeLoads(browser, env, route, options.viewports) : upstream().loads();
	// Before the journeys, as a check forces states before journeys that send writes: what a journey writes could show in a state.
	const states = want('forced_states') ? await observeForcedStates(browser, env, route, options.viewports[0]!, loads.samples) : undefined;
	// What the original's loads held as loops (an autoplaying carousel) stays held in every page its journeys open, as a check holds it.
	const timers = [...new Set(loads.samples.flatMap((c) => Object.values(c.pages).flatMap((p) => p.timers ?? [])))].sort();
	const held = timers.length ? { ...env, skipTimers: timers } : env;
	const journeys = want('journeys') ? await observeJourneys(browser, held, route, options.viewports[0]!, options.explore) : undefined;
	// After the journeys, as a check probes after them: the probes are asked what the journeys gave them.
	const probes = want('probes') ? await observeOriginalProbes(browser, held, route, options.viewports[0]!, journeys ?? upstream().journeys()) : undefined;
	// After the probes, as a check uses controls after its probe sequences, on pages holding the same loops.
	const parity = want('control_parity') ? await observeParity(browser, held, route, options.viewports[0]!, options.webkit) : undefined;
	// After control parity, as a check taps, opens menus and presses shortcuts after its control uses, in that order; with the loads' loops held, as a check holds them.
	const touch = want('touch') ? await observeTouchOriginal({ chromium: browser, ...(options.webkit ? { webkit: options.webkit } : {}) }, held, route, journeys ?? upstream().journeys()) : undefined;
	const menus = want('menus') ? await observeOldMenus(browser, held, route, options.viewports) : undefined;
	const shortcuts = want('shortcuts') ? await observeOldShortcuts(browser, held, route, options.viewports[0]!) : undefined;
	const marked = want('routes') ? clientOnly(journeys ?? { replays: upstream().replays() }) : undefined;
	return { route: seen.route, served: seen.served, viewports: options.viewports.map((v) => v.name), loads, ...(states ? { states } : {}), ...(journeys ? { journeys } : {}), ...(probes ? { probes } : {}), ...(parity ? { parity } : {}), ...(touch ? { touch } : {}), ...(menus ? { menus } : {}), ...(shortcuts ? { shortcuts } : {}), ...(marked !== undefined ? { clientOnly: marked } : {}), ...(options.tables ? { tables: options.tables } : {}) };
}

/** What finishing a route names: the layout owners its journeys were explored under, and the recording's rows it read. */
export interface WriteOptions {
	/** The tables produced; the observation's, or every table when left out. */
	readonly tables?: ReadonlySet<Table>;
	readonly owners?: string;
	readonly upstream?: UpstreamRoute;
}

/** Every row of one route's observations, then the route finished with the tables produced, so a finished route is whole. */
export async function writeObserved(writer: DatasetWriter, path: string, seen: ObservedRoute | Omit<RouteRow, 'live'>, options: WriteOptions = {}): Promise<RouteRow | undefined> {
	const tables = options.tables ?? ('served' in seen ? seen.tables : undefined);
	if ('served' in seen && seen.states && producing(tables, 'forced_states')) await writeForcedStates(writer, path, seen.states);
	if ('served' in seen && seen.probes && producing(tables, 'probes')) await writeProbes(writer, path, seen.probes);
	if ('served' in seen && seen.parity && producing(tables, 'control_parity')) await writeParity(writer, path, seen.viewports[0]!, seen.parity);
	if ('served' in seen && seen.touch && producing(tables, 'touch')) await writeTouch(writer, path, seen.touch);
	if ('served' in seen && seen.menus && producing(tables, 'menus')) await writeMenus(writer, path, seen.menus);
	if ('served' in seen && seen.shortcuts && producing(tables, 'shortcuts')) await writeShortcuts(writer, path, seen.shortcuts);
	const row = await writeRoute(writer, path, seen, tables);
	writer.finish(path, tables ?? TABLES.filter((t) => !SITE_TABLES.has(t)), { ...(options.owners !== undefined ? { owners: options.owners } : {}), ...(options.upstream ? { upstream: (t) => options.upstream!.digest(t) } : {}) });
	return row;
}

/** The rows of one route's observations but its forced states, probes, control parity, touch, menus and shortcuts, of the tables produced, its routes row last. */
export async function writeRoute(writer: DatasetWriter, path: string, seen: RouteObservation | Omit<RouteRow, 'live'>, tables?: ReadonlySet<Table>): Promise<RouteRow | undefined> {
	const want = (t: Table) => producing(tables ?? ('served' in seen ? seen.tables : undefined), t);
	if (!('served' in seen)) {
		if (!want('routes')) return undefined;
		await writer.add('routes', keys.route(path), path, seen);
		return seen;
	}
	if (want('served')) await writer.add('served', keys.served(path, null), path, seen.served);
	if (want('loads')) {
		for (const [i, sample] of seen.loads.samples.entries()) await writer.add('loads', keys.load(path, seen.viewports, i), path, sample);
		await writer.add('loads', keys.load(path, seen.viewports, -1), path, { loads: seen.loads.loads });
		for (const answer of seen.loads.answers) await writer.add('responses', keys.response(answer.url, 'GET', 'browser'), path, answer);
	}
	if (seen.journeys && want('journeys')) {
		const { journeys: plain, elements, ...exploration } = seen.journeys.explored;
		await writer.add('journeys', keys.exploration(path), path, { ...exploration, journeys: plain.length, elements: elements.length, arrivalJourneys: seen.journeys.arrival });
		for (const [i, j] of plain.entries()) await writer.add('journeys', keys.journey(path, i), path, journeyRow(j));
		for (const [i, e] of elements.entries()) await writer.add('controls', keys.control(path, e.signature, i), path, e);
		for (const [mode, runs] of Object.entries(seen.journeys.replays) as [ReplayMode, readonly Run[]][])
			for (const [sample, run] of runs.entries()) for (const [j, steps] of run.entries()) await writer.add('replays', keys.replay(path, mode, j, sample), path, steps);
	}
	if (!want('routes')) return undefined;
	const sockets = seen.loads.samples.some((s) => Object.values(s.pages).some((p) => p.sockets?.length));
	const live = { ...(sockets ? { loads: true as const } : {}), ...((seen.clientOnly ?? clientOnly(seen.journeys!)) ? {} : { journeys: true as const }) };
	const row: RouteRow = { ...seen.route, ...(Object.keys(live).length ? { live } : {}) };
	await writer.add('routes', keys.route(path), path, row);
	return row;
}
