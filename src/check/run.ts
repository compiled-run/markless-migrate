import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { chromium, firefox, webkit, type Browser } from 'playwright';
import { Relauncher } from '../convert/relaunch.ts';
import { digest } from '../data/codec.ts';
import { recording, RouteLog, type Producers } from '../data/rows.ts';
import { conditionsId, ownersDigest, type Conditions } from '../data/original/dataset.ts';
import { datasetGaps, originalAnswers, originalJourneys, originalLoads, originalMenus, originalParity, originalProbes, originalRoute, originalShortcuts, originalStates, originalTouch, type OriginalJourneys } from '../data/original/read.ts';
import { changingJourneys, type BuildFacts } from '../data/original/answers.ts';
import { DatasetError, type Dataset } from '../data/original/store.ts';
import { GuardedObservations, type Observations } from '../data/observations.ts';
import { checkEmbeds, type EmbedCheckOptions } from '../embed/check.ts';
import { matchRoute } from '../source/pattern.ts';
import { isSwitched } from '../switch/state.ts';
import type { Status } from '../status.ts';
import { acceptedRoute, type Accept } from './accepted.ts';
import { CONTINUES, continuedText, continuing, Continuation, type Continued, type ContinueOptions } from './continuation.ts';
import { joinRounds, plannedLoad, readParts, readPlan, sliceJourneys, SliceDone, writePart, writePlan, type Slicing } from './journey-slices.ts';
import { journeysFile, journeysJson, RouteArtifacts, SHOTS_DIR, shotName, type Png } from './artifacts.ts';
import type { AutomaticRule } from './automatic.ts';
import { accessFailures, compareLogin, loginRoutes, saveState, saysDenied, signIn, type AuthConfig, type RoleSpec } from './auth.ts';
import { detectChallenge } from './blocked.ts';
import { ENGINE_NAMES, ENGINES, type Engine } from './engines.ts';
import { adoptAnswers, DEFINITE, defaultEnv, isLoopback, LAUNCH, offerAnswers, probeWall, pushRecording, resetSharedAnswers, shareAnswers, storedAnswers, tagHeaders, type SideEnv, type StorageState, type StoredAnswer, type WallHit } from './browser.ts';
import { checkBusyCpu, type BusyCpuOptions } from './busy-cpu.ts';
import { closedOnExit } from './close-on-exit.ts';
import { OldCache } from './cache.ts';
import { captureRoute, captureRouteHttp, landing, mime, pageLoads, thirdPartyLoads } from './capture.ts';
import { checkClock } from './clock-shift.ts';
import { drawsAtRandomOn, forgetFailures, httpFailures, type Probe } from './compare.ts';
import { observeControlParity, paritySettings, type ControlParityOptions } from './control-parity.ts';
import type { ParityRow } from './control-parity-compare.ts';
import { checkCoverage } from './coverage-check.ts';
import { everyRecording, readRecording, recordable, slug, writeRecording } from './data.ts';
import { checkEndpoint, checkRedirect, isPage } from './endpoints.ts';
import { DEFAULT_FREEZE, withDrawnSeed, type FreezeOptions } from './freeze.ts';
import { stillClock } from './noise.ts';
import { layoutOwners, LAYOUT_SURVEY_VERSION, surveyRows, type LayoutSurvey, type SurveyRow } from './layout-survey.ts';
import { hashLinkFailures } from './hash-links.ts';
import type { OldRouting } from './hash-routes.ts';
import { HINTS } from './hints.ts';
import { renderHtmlParts } from './html.ts';
import { classify, InfrastructureError, Scope } from './infrastructure.ts';
import { drawnJourneys, themed } from './journeys-compare.ts';
import { DEFAULT_JOURNEY_BUDGET_MS, doorPageErrors, explore, replay, replayAll, replayDestructive, survey, type Exploration, type ExploreOptions, type Journey, type KeepReplay, type Run as RunResults } from './journeys.ts';
import { learnLiveCounts, pinnedCounts } from './live-counts.ts';
import { mergeRecordings, recordLive, restRecords } from './live-record.ts';
import { measureLoad, type LoadOptions } from './load.ts';
import { locateFailures } from './locate.ts';
import { motionRules, type MotionOptions } from './motion-compare.ts';
import { observeMotion } from './motion.ts';
import { observeScroll } from './scroll-motion.ts';
import { observeDialogs } from './dialogs.ts';
import { checkNavigation, type NavigationOptions, type NavigationResult } from './nav-parity.ts';
import { contractLines, type NetworkRecord } from './network.ts';
import { observeProbes, probesAsked, type ProbeOptions, type SharedProbe, type StoredProbes } from './probes.ts';
import { observeDrawing } from './drawing.ts';
import { observeMenus } from './menus.ts';
import { observeReentry } from './reentry.ts';
import { observeShortcuts } from './shortcuts.ts';
import { observeFeel, type FeelOptions } from './feel.ts';
import { observeLongPress } from './long-press.ts';
import { observeLayerDrag } from './layer-drag.ts';
import type { DrawingRow } from './drawing-compare.ts';
import { CheckProgress } from './progress.ts';
import { measurePsi, psiKey } from './psi.ts';
import { applyLoads, asRole, embedsOnly, finishReport, jsonReport, loadable, outOfPart, roleCompared, routeOutcome, templateGroups, withTemplate, type RunEvent, type RunHeader } from './report-judge.ts';
import { checkResponsiveness, type ResponsivenessOptions } from './responsiveness.ts';
import { auditConfirm, auditDiff, type AuditOptions } from './reuse-audit.ts';
import { measuredOnce, type RunStageReuseOptions } from './run-stage-reuse.ts';
import { keepJourneys, replayReusing, type JourneyReuse } from './journey-reuse.ts';
import { routeDir } from './ship-key.ts';
import { fetchAnswer, reusing, routeBase, RouteStageStore, type StageReuseOptions, type StageTally } from './stage-reuse.ts';
import { writeTally } from './stage-tally.ts';
import { deadlineResult, destructiveCoverage, drawingOnly, feelOnly, loadTimeout, partialResult, probesOnly, roleCheck, stopped, unreachableAlike, unreachableTried, type Deadline, type JourneysRow, type RouteContext, type RouteStages } from './route-judge.ts';
import { selfUrlFailures } from './self-urls.ts';
import { CHECK_AFTER_ANSWER_MS, CHECK_RUN_TIMEOUT_MS, measureRoutesNetwork } from './slow-network.ts';
import { DEFAULT_NAV_LAYOUTS, measureNavTiming, navTimedRoutes } from './nav-timing.ts';
import type { ClientFact, SourceFacts } from './source-facts.ts';
import { mapRules } from './sourcemap.ts';
import { stateNoise, type StatesRequest, type StatesRow, type StatesViewportRow } from './states-compare.ts';
import { explainDefaults, observeStates, observeStatesAgainst } from './states.ts';
import { discoverStates, parseRules } from './stylesheet.ts';
import { groupTemplates, TEMPLATE_THRESHOLD, type TemplateGroup } from './templates.ts';
import { blockedHosts, blocker, type BlockList } from './trackers.ts';
import { ANONYMOUS, VIEWPORTS, type Failure, type HttpCapture, type LoginResult, type PageCapture, type Report, type RouteCapture, type RouteCoverage, type RouteResult, type Viewport } from './types.ts';
import { measureWaste, type WasteReport } from './waste.ts';
import { observeBehaviours } from './inventory-page.ts';
import { observeMedia } from './media.ts';
import { observeTouch } from './touch.ts';
import type { TouchOptions } from './touch-compare.ts';
import type { InventoryRoutes, Served } from './unlisted.ts';
import { bodyText, request } from './http.ts';

export interface CheckOptions {
	readonly oldOrigin: string;
	readonly newOrigin: string;
	readonly routes: readonly string[];
	readonly viewports?: readonly Viewport[];
	/** Locales the inventory found; each route's own hreflang and lang are added. */
	readonly locales?: readonly string[];
	readonly browser?: Browser;
	/** Clock, seed, timezone and locale pinned in the browser; false loads pages unfrozen. */
	readonly freeze?: Partial<FreezeOptions> | false;
	/** Servers that run the recorder render each page load at the frozen time too (`--server-clock`). */
	readonly serverClock?: boolean;
	/** Changes to the shipped tracker block list. */
	readonly block?: BlockList;
	/** Origins marked as staging: writes are sent only when both apps are staging or on this machine. */
	readonly staging?: { readonly old?: boolean; readonly new?: boolean };
	/** What scanning the old app's source found. */
	readonly source?: SourceFacts;
	/** Record OLD's responses per route into dir, or serve them to both apps from there. */
	readonly data?: { readonly mode: 'record' | 'replay'; readonly dir: string; /** While recording, how long a page of each route that spoke to a realtime database stays open to hear its updates. */ readonly liveWindowMs?: number };
	/** Roles to sign in as; every route is checked once per role and once anonymous. */
	readonly auth?: AuthConfig;
	/** Where each role's signed-in storage state is written, per side. */
	readonly authStateDir?: string;
	/** Sent to both apps' own origins only, for example a bot-protection bypass token. */
	readonly headers?: Readonly<Record<string, string>>;
	readonly cookies?: readonly { readonly name: string; readonly value: string }[];
	readonly userAgent?: string;
	/** Paths compared as data rather than as pages; any route whose OLD response is not HTML is too. */
	readonly endpoints?: readonly string[];
	/** Paths the old app redirects: only the status and redirect chain are compared. */
	readonly redirects?: readonly string[];
	/** Source routes that could not be checked for want of a sample value, listed in the report. */
	readonly unchecked?: Report['unchecked'];
	/** Source checkouts of the old and new app, to name the file and line behind each failing element. */
	readonly sourceDirs?: { readonly old?: string; readonly new?: string };
	/** Intended differences (`.migrate/accepted.json`): failures they match are reported as accepted, not red. */
	readonly accepted?: readonly Accept[];
	/** Automatic acceptance rules turned off in `.migrate/overrides.json`. */
	readonly automaticOff?: readonly AutomaticRule[];
	/** Routes checked at once; default half the cores, at most 4. */
	readonly concurrency?: number;
	/** How long exploring each route's interactions may take, and at most how many journeys it records. */
	readonly journeys?: Pick<ExploreOptions, 'budgetMs' | 'maxJourneys' | 'maxDepth'>;
	/** Routes served by the new app (`.migrate/switched.json`): a journey on NEW that reaches any other page gets the old app's, as through the front door. */
	readonly switched?: readonly string[];
	/** Time the first use of every control the journeys exercised and every internal link they followed, old and new, at desktop speed and on a throttled phone. */
	readonly responsiveness?: ResponsivenessOptions;
	/** Record the transitions and animations every interaction starts, and those hovering and focusing each control start, old and new, with motion allowed and with reduced motion. */
	readonly motion?: MotionOptions;
	/** Write each route's result to `<dir>/check-progress/` as it finishes; `resume` takes the results an earlier run of the same check wrote. */
	readonly progress?: { readonly dir: string; readonly resume: boolean };
	/** Compare each embed on the old page with what the new page has in its place: pixels at rest, hovered and focused, at each viewport in light and dark, then what activating it does. */
	readonly embeds?: Omit<EmbedCheckOptions, 'claimed'>;
	/** Compare each sampled page reached by an in-place navigation (a link click, back, forward) with a fresh load of it, on the new app. */
	readonly navigation?: NavigationOptions;
	/** Lighthouse's mobile page load (FCP, LCP, Speed Index, TBT, CLS and the score), a median of several runs per side, after every other check so nothing else competes for the machine. */
	readonly load?: LoadOptions;
	/** `load`: only page load is measured, after nothing else; `embeds`: only the embed step runs, on each page route; `probes`: only the widget probes and the moved clock; `drawing`: only the drawing journey; every other dimension is skipped. */
	readonly only?: 'load' | 'embeds' | 'probes' | 'drawing' | 'feel';
	/** The widget probes (probes.ts) and the moved-clock look (clock-shift.ts) on each page route; left out when absent. */
	readonly probes?: Omit<ProbeOptions, 'shared'>;
	/** Control parity (control-parity.ts) with the widget probes: controls at each width and their boxes, hit points, pop-up places (in WebKit too with `webkit`), pop-up motion, keys and field input. */
	readonly controls?: Omit<ControlParityOptions, 'webkit'> & { readonly webkit?: boolean };
	/** The busy-CPU lane on each template group's representative: its controls used while the machine's CPUs are kept busy, in Chromium, Firefox and WebKit. */
	readonly busyCpu?: BusyCpuOptions;
	/** The behaviour inventory: every handler, animation, scroll behaviour, :hover and :focus rule and media element of each old page, ported or red; with --source, each one the source holds accounted for by the run. */
	readonly behaviours?: boolean;
	/** Every picture of each page compared again at every width once the page was scrolled through and they loaded. */
	readonly media?: boolean;
	readonly shortcuts?: boolean;
	/** Hold a finger, on a phone in Chromium, on each element the original opens something on with a right click, old and new. */
	readonly longPress?: boolean;
	/** Each roving-tabindex widget the original renders (up to 4 a route): a key inside it, then Shift+Tab and Tab, on both sides; focus landing elsewhere than on the original is red. */
	readonly reentry?: boolean;
	/** Each dialog, drawer or sheet the original opens, dragged with a finger at a phone width on both sides; one the original's follows and the port's does not is red. */
	readonly layerDrag?: boolean;
	/** Each control used on both sides at once, its answer read frame by frame and timed under added delays. */
	readonly feel?: Omit<FeelOptions, 'blocked' | 'shared'>;
	/** Tap every control a desktop journey clicked with a finger, on an iPhone in WebKit and an Android phone in Chromium, old and new. */
	readonly touch?: TouchOptions;
	/** The behaviour stages (journeys, the drawing gesture, menus, shortcuts) again in these engines, each engine's port against the same engine's original. */
	readonly behaviourEngines?: readonly Engine[];
	/** This run is one engine's own pass (`check --engine-pass`): each route's behaviour stages in that engine alone, as a unit of work with its own time limit, its rows folded into Chromium's result by the merge (`foldEngine`). Nothing run-level runs: no coverage, navigation, page-load measurement, endpoints or redirects. */
	readonly enginePass?: Engine;
	/** Every route the plan lists and the source's route patterns: a page the original serves that a checked page links to, or its journeys reach, and that this does not list, is red. */
	readonly inventory?: InventoryRoutes;
	/** How long one route's check (as one role) may take before it is stopped and reported as an infrastructure failure. */
	readonly timeoutMs?: number;
	/** One part of a route checked across jobs (journey-slices.ts): exploring it, replaying a slice of its journeys, or joining the slices and checking the rest. */
	readonly slicing?: Slicing;
	/** `--continue-dir`: each route's finished work is kept as it finishes, and a route stopped at its time limit continues from it in the next check given the same dir (continuation.ts). */
	readonly continueDir?: ContinueOptions;
	/** Every route of the old site, each checked for existence on the new app (the coverage dimension). */
	readonly coverage?: readonly string[];
	/** The run checks fewer routes than the plan lists (`total`, null without a plan): the report says so and is never overall green. */
	readonly partial?: { readonly total: number | null };
	/** Above TEMPLATE_THRESHOLD pages, visual, responsiveness and motion run on one representative per template group; false runs them on every page. `patterns` are the source's route patterns. */
	readonly templates?: false | { readonly patterns?: readonly string[]; /** Above how many pages templates are grouped (default TEMPLATE_THRESHOLD). */ readonly threshold?: number; /** Every page of the site when this run checks a shard of it: groups are made over all of them, so a group's representative may be another shard's page. */ readonly site?: readonly string[] };
	/** The site's layout survey (`check --write-layout-survey`), read instead of surveying this run's pages: every shard of a site's check reads the same one, and the merge of the shards gives each route its shared controls' verdicts. */
	readonly layoutSurvey?: LayoutSurvey;
	/** Survey the site's shared layout controls and hand the survey here, checking nothing. */
	readonly writeLayoutSurvey?: (survey: LayoutSurvey) => Promise<void>;
	/** Where OLD's captures and journeys are kept between runs (`.migrate/cache`), reused only while every response the old page loaded is unchanged. */
	readonly cacheDir?: string;
	/** The report directory: each route's screenshots, diffs and motion frames are written under its `shots` as soon as the route is checked, and the report keeps only their paths. */
	readonly artifactsDir?: string;
	/** Told as each page route's check finishes, with its result as the report will keep it. */
	readonly onRoute?: (result: RouteResult) => void | Promise<void>;
	/** Results of routes an earlier run checked whose run-level stages it never reached: each is taken as checked, as `progress.resume` takes its own. */
	readonly resumed?: ReadonlyMap<string, RouteResult>;
	/** Stage rows kept between checks (stage-reuse.ts): a route's stage is answered from its row while what the row depends on is unchanged. */
	readonly stageReuse?: StageReuseOptions;
	/** The run-level stages' measurements kept between checks (run-stage-reuse.ts). */
	readonly runStageReuse?: RunStageReuseOptions;
	/** The reuse audit (reuse-audit.ts): routes checked again in full and compared. */
	readonly audit?: AuditOptions;
	readonly oldRouting?: OldRouting;
	/** Where every observation the check makes is written as it is made, for `check judge` to judge again with no browser. */
	readonly observations?: Observations;
	/** The original's dataset (`--original`): the old side's loads and journeys are read from it by route, not observed; timing stays live and paired. */
	readonly original?: Dataset;
	/** A route the dataset lacks, observed live instead. */
	readonly onDatasetMiss?: (route: string) => void;
	/** The paths the original's build answers with a fixed output (`--original-build`): journeys the producer marked live are read from the dataset when every answer they read is one of them. */
	readonly originalBuild?: BuildFacts;
}


export const DEFAULT_CONCURRENCY = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));

async function pool<T, R>(items: readonly T[], size: number, task: (item: T) => Promise<R>): Promise<R[]> {
	const out: R[] = new Array(items.length);
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const i = next++;
			out[i] = await task(items[i]!);
		}
	};
	await Promise.all(Array.from({ length: Math.max(1, Math.min(size, items.length)) }, worker));
	return out;
}

interface Run {
	readonly old: SideEnv;
	/** OLD's captures and journeys from earlier runs, reused while nothing the old page loads has changed. */
	readonly oldCache?: OldCache;
	/** Where each other engine's original journeys are kept between runs: explored once, read again while nothing the old page loads has changed, also when Chromium's old side comes from the original's dataset (which holds Chromium's runs alone). */
	readonly engineCache?: OldCache;
	/** The engine whose own pass this run is (`check --engine-pass`). */
	readonly enginePass?: Engine;
	/** Which route exercises each shared layout control, as the journeys cache keys it. */
	readonly owners?: readonly (readonly [string, string])[];
	/** With reuse on, the new page's journeys taken back control by control (journey-reuse.ts). */
	readonly journeyReuse?: JourneyReuse;
	readonly original?: Dataset;
	readonly originalBuild?: BuildFacts;
	readonly new: SideEnv;
	readonly frozen: boolean;
	readonly source?: SourceFacts;
	readonly sourceDirs?: { readonly old?: string; readonly new?: string };
	readonly journeys?: ExploreOptions;
	readonly switched?: readonly string[];
	readonly responsiveness?: ResponsivenessOptions;
	readonly motion?: MotionOptions;
	readonly embeds?: EmbedCheckOptions;
	readonly probes?: ProbeOptions;
	readonly controls?: ControlParityOptions;
	readonly busyCpu?: BusyCpuOptions & { readonly browsers: { readonly chromium: Browser; readonly firefox: Browser; readonly webkit: Browser } };
	readonly behaviours?: boolean;
	readonly media?: boolean;
	readonly shortcuts?: boolean;
	readonly longPress?: boolean;
	readonly reentry?: boolean;
	readonly layerDrag?: boolean;
	readonly touch?: TouchOptions & { readonly webkit?: Browser };
	/** The browser of each engine the behaviour stages run in besides Chromium. */
	readonly engines?: Readonly<Partial<Record<Engine, Browser>>>;
	readonly inventory?: InventoryRoutes;
	readonly slicing?: Slicing;
	/** The route's kept work from earlier parts, and where this part keeps its own (continuation.ts). */
	readonly continuation?: Continuation;
}

/** A run that uses each control beside the original. Apart from Run, which is part of every stage's key: what the other stages stored stays good. */
interface FeelingRun extends Run {
	readonly feel?: FeelOptions;
}

/** The hosts the old app's API clients name in absolute URLs. */
export function clientHosts(clients: readonly ClientFact[]): Set<string> {
	const hosts = new Set<string>();
	for (const c of clients) for (const u of [...(c.queries ?? []), ...(c.base ? [c.base] : [])]) {
		const url = URL.parse(u);
		if (url && /^https?:$/.test(url.protocol)) hosts.add(url.host);
	}
	return hosts;
}

async function probe(env: SideEnv, url: string): Promise<Probe> {
	try {
		const response = await request(new URL(url, env.origin), { redirect: 'follow', headers: tagHeaders(env) });
		const headers: Record<string, string> = {};
		response.headers.forEach((value, key) => (headers[key] = value));
		const wall = detectChallenge({ status: response.status, headers, body: '' });
		if (wall && DEFINITE.test(wall.evidence)) env.walls?.push({ status: response.status, ...wall });
		await response.body?.cancel();
		return { status: response.status, contentType: mime(response.headers.get('content-type')) };
	} catch (error) {
		// The new app not answering is the network's failure, not a file it lacks: the route is not checked rather than red.
		if (classify(error)) throw error;
		return { status: 0, contentType: '' };
	}
}

export function loadsDiffer(a: RouteCapture, b: RouteCapture): boolean {
	if (JSON.stringify(a.http) !== JSON.stringify(b.http)) return true;
	return Object.entries(a.pages).some(([viewport, pa]) => {
		const pb = b.pages[viewport];
		if (!pb) return true;
		const facts = (p: PageCapture) => JSON.stringify([p.aria, p.text, p.seo, p.fonts, p.elements.map((el) => [el.text, el.name, el.style]), p.network ? contractLines(p.network, a.origin) : []]);
		return facts(pa) !== facts(pb) || !pa.screenshot.equals(pb.screenshot);
	});
}

async function negotiate(env: SideEnv, route: string, locales: readonly string[]): Promise<Record<string, string>> {
	const out: Record<string, string> = {};
	for (const locale of locales) {
		const http = await captureRouteHttp(env, route, { 'accept-language': locale, ...tagHeaders(env) }).catch(() => undefined);
		out[locale] = http ? http.chain.at(-1)!.url : '(no response)';
	}
	return out;
}

/**
 * The original's stored journeys of the route, or undefined when they are that moment's data and observed live. The
 * producer marks a route's journeys live when any step made a request; with the original's build facts, only a write, a
 * request not a GET, or a GET of a path the build computes per request keeps them live.
 */
function storedJourneysOf(run: Run, route: string): OriginalJourneys | undefined {
	if (!run.original || !run.original.holds('journeys', route)) return undefined;
	// Explored under other layout owners than this run deals, they are not the journeys this run would explore.
	const owners = run.original.owners(route);
	if (owners !== undefined && owners !== ownersDigest(run.owners ?? [])) return undefined;
	const marked = originalRouteRow(run.original, route).live?.journeys;
	if (marked && !run.originalBuild) return undefined;
	const stored = fromDataset(route, () => originalJourneys(run.original!, route));
	return marked && changingJourneys(stored, run.originalBuild!) ? undefined : stored;
}

/** A row the check reads from the original's dataset; one it lacks stops the route as not checked, never observed live instead. */
function fromDataset<T>(route: string, read: () => T): T {
	try {
		return read();
	} catch (error) {
		if (!(error instanceof DatasetError)) throw error;
		throw new InfrastructureError({ cause: 'not in the original dataset', message: `${route}: ${error.message}` });
	}
}

const originalRouteRow = (dataset: Dataset, route: string) => fromDataset(route, () => originalRoute(dataset, route));

/** OLD's half of the touch or menus stage, read when the route's loads are read from the recording and its loads and journeys are not that moment's data; undefined (and the stage observed live) otherwise, or when the dataset lacks the table. */
const heldHalf = <T>(run: Run, route: string, read: (dataset: Dataset) => T | undefined): T | undefined => {
	if (!run.original) return undefined;
	const live = originalRouteRow(run.original, route).live;
	return live?.loads || live?.journeys || !run.original.holds('loads', route) ? undefined : read(run.original);
};

/** The old half of the shortcuts stage, read when the dataset holds the table and the route's loads are not that moment's data. */
const storedShortcuts = (run: Run, route: string, viewport: Viewport) => (run.original && !originalRouteRow(run.original, route).live?.loads && run.original.holds('loads', route) ? fromDataset(route, () => originalShortcuts(run.original!, route, viewport.name)) : undefined);

/** What the run's conditions are, as an original's dataset names those it was produced under. */
export function originalConditions(options: Pick<CheckOptions, 'viewports' | 'freeze' | 'block' | 'journeys' | 'switched' | 'oldRouting' | 'serverClock' | 'oldOrigin' | 'newOrigin' | 'staging'>, role: string | null = null): Conditions {
	const freeze: FreezeOptions | false = options.freeze === false ? false : { ...DEFAULT_FREEZE, ...options.freeze };
	return {
		viewports: options.viewports ?? VIEWPORTS,
		freeze,
		block: { add: options.block?.add ?? [], allow: options.block?.allow ?? [] },
		sendWrites: writesAllowed(options),
		serverClock: Boolean(options.serverClock && freeze),
		journeys: { ...(options.journeys?.budgetMs !== undefined ? { budgetMs: options.journeys.budgetMs } : {}), ...(options.journeys?.maxJourneys !== undefined ? { maxJourneys: options.journeys.maxJourneys } : {}), ...(options.journeys?.maxDepth !== undefined ? { maxDepth: options.journeys.maxDepth } : {}) },
		switched: [...(options.switched ?? [])].sort(),
		...(options.oldRouting ? { routing: options.oldRouting } : {}),
		role,
	};
}

/** The side with the drawn seed (freeze.ts drawnSeed): the original's second load and replay, and the port's extra ones where the original drew values at random. */
export const drawnSide = (env: SideEnv): SideEnv => ({ ...env, freeze: withDrawnSeed(env.freeze) });

type Loaded = { olds: RouteCapture[]; next: RouteCapture; loads: readonly string[]; nextDrawn?: RouteCapture };

/** The port loaded with the drawn seed as well, when the old loads hold a value drawn at random: one the port writes the same both times is a constant standing in for a draw. */
async function withDrawn(browser: Browser, run: Run, route: string, viewports: readonly Viewport[], loaded: Loaded): Promise<Loaded> {
	if (!run.new.freeze || !drawsAtRandomOn(loaded.olds)) return loaded;
	return { ...loaded, nextDrawn: await captureRoute(browser, run.new.origin, route, viewports, drawnSide(run.new)) };
}

/**
 * Two loads of OLD and one of NEW, and a third of OLD after NEW when the first two differ; OLD's from the cache when nothing it
 * loaded changed since. The second OLD load runs with the drawn seed, the others with the shared one, so a value the page draws
 * at random differs between the first two loads and not between the first and third.
 */
async function loadBoth(browser: Browser, run: Run, route: string, viewports: readonly Viewport[]): Promise<Loaded> {
	const stored = run.original && !originalRouteRow(run.original, route).live?.loads && run.original.holds('loads', route) ? fromDataset(route, () => originalLoads(run.original!, route, viewports)) : undefined;
	if (stored) {
		for (const page of stored.olds.flatMap((o) => Object.values(o.pages))) shareAnswers(page.network?.records ?? [], run.old.origin);
		if (run.new.liveCounts) await learnLiveCounts(stored.olds, run.new.liveCounts);
		const olds = [...stored.olds];
		return withDrawn(browser, run, route, viewports, { olds, loads: stored.loads, next: await captureRoute(browser, run.new.origin, route, viewports, run.new) });
	}
	const key = { route, viewports };
	const cached = await run.oldCache?.read<{ olds: RouteCapture[]; loads: string[]; answers?: StoredAnswer[] }>('captures', run.old, key);
	// The new page gets the third-party answers the cached old page read; one this run already got differently means the old page is loaded again.
	if (cached && (await adoptAnswers(cached.answers ?? []))) {
		for (const page of cached.olds.flatMap((o) => Object.values(o.pages))) shareAnswers(page.network?.records ?? [], run.old.origin);
		if (run.new.liveCounts) await learnLiveCounts(cached.olds, run.new.liveCounts);
		return withDrawn(browser, run, route, viewports, { olds: cached.olds, loads: cached.loads, next: await captureRoute(browser, run.new.origin, route, viewports, run.new) });
	}
	if (cached) run.oldCache?.demote();
	// The OLD loads must not overlap, or time-based noise (clocks, counters) looks stable; the third comes after NEW so it brackets it in time.
	const oldA = await captureRoute(browser, run.old.origin, route, viewports, run.old);
	if (run.new.liveCounts) await learnLiveCounts([oldA], run.new.liveCounts);
	const [oldB, next] = await Promise.all([captureRoute(browser, run.old.origin, route, viewports, drawnSide(run.old)).then((c): RouteCapture => ({ ...c, drawnSeed: true })), captureRoute(browser, run.new.origin, route, viewports, run.new)]);
	const olds = [oldA, oldB];
	if (loadsDiffer(oldA, oldB)) olds.push(await captureRoute(browser, run.old.origin, route, viewports, run.old));
	const loads = [...new Set(olds.flatMap((o) => Object.values(o.pages).flatMap((p) => pageLoads.get(p) ?? [])))];
	const answers = await storedAnswers([...new Set(olds.flatMap((o) => Object.values(o.pages).flatMap((p) => thirdPartyLoads.get(p) ?? [])))]);
	// A page that heard a live database is that moment's data: it is loaded afresh each run unless the data is replayed.
	if (!olds.some((o) => Object.values(o.pages).some((p) => p.sockets?.length))) await run.oldCache?.write('captures', run.old, key, loads, { olds, loads, answers });
	return withDrawn(browser, run, route, viewports, { olds, next, loads });
}

// Which pixels a step changed varies a little from run to run; a third run is for steps whose other results differ.
const unframed = (key: string, value: unknown) => (key === 'regions' || key === 'answeredMs' || key === 'shift' ? undefined : value);

/** How the old app answers each path: its status after redirects, whether it is an HTML page, and where it landed. */
async function servedPaths(env: SideEnv, paths: readonly string[]): Promise<Served[]> {
	return pool(paths, 8, async (path): Promise<Served> => {
		const http = await captureRouteHttp(env, path, tagHeaders(env)).catch(() => undefined);
		if (!http) return { path, status: 0, page: false, landed: path };
		const landed = new URL(http.chain.at(-1)!.url, env.origin);
		return { path, status: http.status, page: isPage(http.contentType), landed: landed.origin === new URL(env.origin).origin ? `${landed.pathname}${landed.search}` : landed.href };
	});
}

export async function servesPage(env: SideEnv, path: string): Promise<boolean> {
	try {
		const response = await request(new URL(path, env.origin).href, { redirect: 'manual', headers: tagHeaders(env), signal: AbortSignal.timeout(15_000) });
		await response.body?.cancel();
		return response.status < 400;
	} catch {
		return true;
	}
}

// Every timing sample is a fresh round: five a side is the fewest a one-sided exact test can reject at.
const RETIMES = 5;

/** What each stage of one route's check observes, with the browser and both apps. */
function liveProducers(browser: Browser, run: Run, watched: Run, walls: { readonly old: readonly WallHit[]; readonly new: readonly WallHit[] }, route: string, viewports: readonly Viewport[], logins: readonly string[], seen: { loaded?: RouteStages['load']['value'] } = {}): Producers {
	const viewport = viewports[0]!;
	let loadReq = '';
	let slicedRow: Promise<JourneysRow> | undefined;
	const sliced = () => {
		const sides = steady();
		return (slicedRow ??= slicedJourneys(browser, { ...watched, old: sides.old, new: sides.new }, route, viewport, frontOf(sides.new), watched.slicing!, { req: loadReq, value: load() }));
	};
	const load = () => {
		if (!seen.loaded) throw new Error(`${route} was not loaded before a stage that reads its page loads`);
		return seen.loaded;
	};
	const door = { old: watched.old.origin, serves: (path: string) => isSwitched([route, ...(watched.switched ?? [])], path), ...(watched.old.storageState ? { storageState: watched.old.storageState } : {}), ...(watched.old.signIn ? { signIn: watched.old.signIn } : {}) };
	// A hash-routed old server only ever serves its shell, so no request of its pages can be handed to the new app.
	const frontOf = (next: SideEnv): SideEnv => (watched.old.routing === 'hash' ? next : { ...next, frontDoor: door });
	// What a capture of each side held as a loop (an autoplaying carousel) stays held on every page the route opens after it.
	const timersOf = (captures: readonly RouteCapture[]) => [...new Set(captures.flatMap((c) => Object.values(c.pages).flatMap((p) => p.timers ?? [])))].sort();
	const held = (env: SideEnv, timers: readonly string[]): SideEnv => (timers.length ? { ...env, skipTimers: timers } : env);
	const steady = () => {
		const { olds, next } = load();
		return { old: held(watched.old, timersOf(olds)), new: held(watched.new, timersOf([next])) };
	};
	// A stage a run takes without the page load (--only probes) has no capture to hold loops from.
	const later = () => (seen.loaded ? steady() : { old: watched.old, new: watched.new });
	const engineOf = (engine: Engine | undefined): Browser => {
		if (!engine) return browser;
		const found = watched.engines?.[engine];
		if (!found) throw new Error(`${route}: the check asked for ${ENGINE_NAMES[engine]}, which this run did not start`);
		return found;
	};
	return {
		wall: async () => {
			const [old, next] = await Promise.all([probeWall(run.old, route, 'old'), probeWall(run.new, route, 'new')]);
			return { ...(old ? { old } : {}), ...(next ? { new: next } : {}) };
		},
		gate: async ({ role }) => {
			const [a, b, n] = await Promise.all([captureRouteHttp(run.old, route, tagHeaders(run.old)), captureRouteHttp(run.old, route, tagHeaders(run.old)), captureRouteHttp(run.new, route, tagHeaders(run.new))]);
			const guarded = run.source?.guarded?.some((pattern) => matchRoute(pattern, route)) ? { old: { saysDenied: await deniedPage(run.old, a) }, new: { saysDenied: await deniedPage(run.new, n) } } : undefined;
			const decided = accessFailures(route, role, a, n, logins, guarded);
			return decided.comparable ? { comparable: true, failures: decided.failures } : { comparable: false, failures: [...httpFailures(route, [a, b], n), ...decided.failures] };
		},
		load: async (request) => {
			loadReq = digest(request);
			if (watched.slicing && watched.slicing.mode !== 'explore') {
				const given = plannedLoad(await readPlan(watched.slicing.dir), request);
				for (const page of given.olds.flatMap((o) => Object.values(o.pages))) shareAnswers(page.network?.records ?? [], watched.old.origin);
				if (watched.new.liveCounts) await learnLiveCounts(given.olds, watched.new.liveCounts);
				return (seen.loaded = given);
			}
			return (seen.loaded = await loadBoth(browser, watched, route, request.light ? viewports.slice(0, 1) : viewports));
		},
		assets: async ({ urls }) => {
			const found = await pool(urls, 8, (url) => probe(watched.new, url));
			return urls.map((url, i) => [url, found[i]!] as const);
		},
		negotiate: ({ languages }) => Promise.all([negotiate(watched.old, route, languages), negotiate(watched.old, route, languages), negotiate(watched.new, route, languages)]),
		selfUrls: () => selfUrlFailures(route, Object.values(load().next.pages)[0]?.seo ?? {}, watched.new),
		// Forced states are the joining part's: the exploring and replaying parts end with their journeys part, whichever stage asks first.
		states: (asked) => (watched.slicing && watched.slicing.mode !== 'finish' ? sliced().then((): never => { throw new SliceDone(watched.slicing!.mode, route); }) : observeRouteStates(browser, { ...watched, ...later() }, route, viewports, load().olds, asked)),
		journeys: ({ engine }) => {
			if (watched.slicing && !engine) return sliced();
			const sides = steady();
			return observeJourneys(engineOf(engine), { ...watched, old: sides.old, new: sides.new }, route, viewport, frontOf(sides.new), load().loads, engine);
		},
		arrival: async ({ entry, journeys, engine }) => {
			if (!(await servesPage(watched.new, entry))) return null;
			const sides = steady();
			if (engine) {
				const on = engineOf(engine);
				const [a, b, next] = await Promise.all([replayAll(on, sides.old, route, viewport, journeys), replayAll(on, sides.old, route, viewport, journeys), replayAll(on, sides.new, route, viewport, journeys)]);
				return { a, b, next };
			}
			const held = storedJourneysOf(watched, route);
			if (held) {
				const stored = held.arrival;
				// Replays of other arrival journeys than this check builds are the original's too, observed live.
				if (stored && digest(stored.journeys) === digest(journeys)) return { a: stored.runs[0]!, b: stored.runs[1]!, next: await replayAll(browser, sides.new, route, viewport, journeys) };
			}
			const [a, b, next] = await Promise.all([replayAll(browser, sides.old, route, viewport, journeys), replayAll(browser, sides.old, route, viewport, journeys), replayAll(browser, sides.new, route, viewport, journeys)]);
			return { a, b, next };
		},
		retime: ({ set, journey, engine }) => profiled(route, `retime ${set}${engine ? ` in ${ENGINE_NAMES[engine]}` : ''}`, async () => {
			const sides = steady();
			const other = set === 'main' ? frontOf(sides.new) : sides.new;
			const on = engineOf(engine);
			const rounds: { old: RunResults[number]; next: RunResults[number] }[] = [];
			for (let i = 0; i < RETIMES; i++) {
				const old = await replay(on, sides.old, route, viewport, journey).catch(() => []);
				rounds.push({ old, next: await replay(on, other, route, viewport, journey).catch(() => []) });
			}
			return rounds.map((r) => ({ old: [...r.old], next: [...r.next] }));
		}),
		clock: () => checkClock(browser, later(), route, viewport),
		probes: ({ notify, prefixes = [] }) => {
			const sides = later();
			return observeProbes(browser, sides, route, viewport, notify, watched.probes, prefixes, storedProbes(watched, route, viewport, probesAsked(notify, prefixes, sides.old)));
		},
		parity: ({ film, webkit }) => observeRouteParity(browser, watched, later(), route, viewport, { ...watched.controls, webkit: webkit ? watched.controls?.webkit : undefined, film }),
		drawing: ({ engine }) => observeDrawing(engineOf(engine), later(), route, viewport),
		menus: ({ engine, viewports: names }) => observeMenus(engineOf(engine), later(), route, names ? viewports.filter((v) => names.includes(v.name)) : viewports, engine ? undefined : heldHalf(watched, route, (dataset) => originalMenus(dataset, route))),
		shortcuts: ({ engine }) => observeShortcuts(engineOf(engine), later(), route, viewport, engine ? undefined : storedShortcuts(watched, route, viewport)),
		longPress: () => observeLongPress(browser, later(), route, viewports),
		reentry: () => observeReentry(browser, later(), route, viewport),
		layerDrag: () => observeLayerDrag(browser, later(), route, viewports.find((v) => v.isMobile) ?? VIEWPORTS.find((v) => v.isMobile)!),
		feel: async () => observeFeel(browser, later(), route, viewports, (watched as FeelingRun).feel, watched.old.storageState ? digest(watched.old.storageState).slice(0, 12) : ''),
		touch: ({ controls }) => {
			const cont = watched.continuation;
			// A route with many controls can take longer to tap than its limit: with a continuation, each control's taps are kept as they finish.
			const keep = cont ? <T>(name: string, inputs: unknown, work: () => Promise<T>) => cont.unit('touch: each control tapped on each phone, kept as it finishes', name, inputs, work) : undefined;
			return observeTouch({ chromium: browser, ...(watched.touch?.webkit ? { webkit: watched.touch.webkit } : {}) }, later(), route, controls, watched.touch, heldHalf(watched, route, (dataset) => originalTouch(dataset, route)), keep);
		},
		busy: () => checkBusyCpu(watched.busyCpu!.browsers, later(), route, viewport, watched.busyCpu),
		motion: ({ journeys }) => observeMotion(browser, later(), route, viewport, journeys, { ...watched.motion, rules: motionRules(parseRules(load().olds[0]!.pages[viewport.name]?.stylesheets ?? [])) }),
		scroll: () => observeScroll(browser, later(), route, viewports),
		dialogs: ({ journeys }) => observeDialogs(browser, later(), route, viewports, journeys),
		responsiveness: ({ journeys }) => checkResponsiveness(browser, later(), route, journeys, watched.responsiveness),
		embeds: async () => {
			const out = await checkEmbeds(browser, later(), route, viewports, watched.embeds!);
			return { failures: out.failures, shots: out.shots };
		},
		locate: async ({ failures }) => {
			const { olds, next } = load();
			const located = await locateFailures({ failures } as unknown as RouteResult, { route, old: olds[0]!, next, sides: { old: { origin: watched.old.origin, dir: watched.sourceDirs?.old }, new: { origin: watched.new.origin, dir: watched.sourceDirs?.new } }, ...(watched.source ? { facts: watched.source } : {}) });
			return { patches: located.failures.map((f, i) => (f === failures[i] ? null : { ...(f.old ? { old: f.old } : {}), ...(f.new ? { new: f.new } : {}), where: f.where! })), ...(located.newFiles ? { newFiles: located.newFiles } : {}) };
		},
		hashLinks: () => hashLinkFailures(browser, run.new, route, viewport),
		behaviours: () => observeBehaviours(browser, later(), route, viewport),
		media: ({ viewports: names }) => observeMedia(browser, later(), route, viewports.filter((v) => names.includes(v.name))),
		served: ({ paths }) => servedPaths(watched.old, paths),
		walls: async () => ({ ...(walls.old[0] ? { old: walls.old[0] } : {}), ...(walls.new[0] ? { new: walls.new[0] } : {}) }),
	};
}

/** The probes' old half from the original's dataset, when it holds one asked the same and the route's loads and journeys are not that moment's data; else none, and the old side is probed live. */
function storedProbes(run: Run, route: string, viewport: Viewport, asked: unknown): StoredProbes | undefined {
	const live = run.original && originalRouteRow(run.original, route).live;
	return run.original && !live?.loads && !live?.journeys ? fromDataset(route, () => originalProbes(run.original!, route, viewport.name, asked)) : undefined;
}

// Forces every state the OLD stylesheets style, on the first viewport, and traces each default-state computed style the judge asks about to its OLD rule.
async function observeRouteStates(browser: Browser, run: Run, route: string, viewports: readonly Viewport[], olds: readonly RouteCapture[], asked: StatesRequest): Promise<StatesRow> {
	const sources = olds[0]!.pages[viewports[0]!.name]?.stylesheets ?? [];
	const states = discoverStates(sources);
	const rules = asked.viewports.length ? await mapRules(parseRules(sources), sources, run.old.origin, run.sourceDirs?.old) : [];
	const out: StatesViewportRow[] = [];
	// With the old loads stored, the old half of every state is too: its shots, styles and noise come from one producer run.
	const stored = run.original && !originalRouteRow(run.original, route).live?.loads && run.original.holds('loads', route) && run.original.holds('forced_states', route);
	for (const { name, forced, explain } of asked.viewports) {
		const viewport = viewports.find((v) => v.name === name)!;
		const envs = { old: run.old, new: run.new };
		if (!stored) out.push(await observeStates({ browser, envs, route, viewport, states: forced ? states : [], rules, noise: stateNoise(olds, name), explain }));
		else if (forced) out.push(await observeStatesAgainst({ browser, envs, route, viewport, stored: fromDataset(route, () => originalStates(run.original!, route, name, sources)), rules, explain }));
		else out.push({ viewport: name, explained: await explainDefaults(browser, run.old, route, viewport, rules, explain), base1: [], baseN: [], states: [] });
	}
	return { viewports: out };
}

/** How the journeys stage is split when a route continues: the units each part keeps as they finish. */
const EXPLORE_SPLIT = 'journeys: the exploration of the original control by control';

/** How the replays are kept when a route continues: each journey's replay as it finishes, by the side and pass it belongs to. */
const REPLAY_SPLIT = 'journeys: each replay kept as its journey finishes';

/** Each journey's replay on one side, kept as it finishes when the route continues (`what` names the side and the pass). */
const keptReplays = (run: Run, what: string): KeepReplay | undefined => {
	const cont = run.continuation;
	return cont ? (journey, replayed) => cont.unit(REPLAY_SPLIT, what, journey, replayed) : undefined;
};

/** A later part of the journeys stage as one kept unit when the route continues, keyed by the journeys it works on. */
const tailUnit = (run: Run, on: string, inputs: unknown) => <T>(name: string, work: () => Promise<T>): Promise<T> => (run.continuation ? run.continuation.unit('journeys: each later part (session-ending, unreachable, dark-mode replays) whole', `${name}${on}`, inputs, work) : work());

// Control parity, its old half read from the original's dataset where it holds it for this stage's settings and loops, as the
// forced states' is; observed live where it does not (a recording without the table, a route whose loads are live or not recorded).
async function observeRouteParity(browser: Browser, run: Run, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, viewport: Viewport, options: ControlParityOptions): Promise<ParityRow> {
	const stored = run.original && !options.during && !originalRouteRow(run.original, route).live?.loads && run.original.holds('loads', route) ? fromDataset(route, () => originalParity(run.original!, route, paritySettings(viewport, options), sides.old.skipTimers ?? [])) : undefined;
	return observeControlParity(browser, sides, route, viewport, options, stored).catch((error: unknown) => fromDataset(route, () => { throw error; }));
}

// Explores OLD, then replays every journey on OLD again (with the drawn seed) and on NEW; a third OLD replay, with the shared seed, confirms noise when the first two differ.
// Journeys that end the session or delete run last, each in a fresh session, so what they end or delete cannot change what the others saw.
// In another engine (`engine`) the original's dataset, which holds Chromium's runs, is not read: that engine's original is explored once, and its runs kept in the old-side store under that engine.
async function observeJourneys(browser: Browser, run: Run, route: string, viewport: Viewport, front: SideEnv, loads: readonly string[], engine?: Engine): Promise<JourneysRow> {
	const held = engine ? undefined : storedJourneysOf(run, route);
	if (held) return storedJourneys(browser, run, route, viewport, front, held);
	const key = { route, viewport, budgetMs: run.journeys?.budgetMs, maxJourneys: run.journeys?.maxJourneys, owners: run.owners, switched: run.switched, skipTimers: run.old.skipTimers ?? [], ...(engine ? { engine } : {}) };
	const store = engine ? (run.engineCache ?? run.oldCache) : run.oldCache;
	const cached = loads.length ? await store?.read<OldJourneys>('journeys', run.old, key) : undefined;
	const cont = run.continuation;
	const on = engine ? ` in ${ENGINE_NAMES[engine]}` : '';
	const exploreOld = () => profiled(route, 'explore old', () => explore(browser, run.old, route, viewport, { ...run.journeys, serves: (path) => isSwitched([route, ...(run.switched ?? [])], path), ...(cont ? { remember: <T>(name: string, inputs: unknown, work: () => Promise<T>) => cont.unit(EXPLORE_SPLIT, `${name}${on}`, inputs, work) } : {}) }));
	const explored = cached?.explored ?? (await (cont ? cont.unit(EXPLORE_SPLIT, `exploration${on}`, key, exploreOld) : exploreOld()));
	if (explored.incomplete) throw new InfrastructureError({ cause: 'incomplete', message: `${explored.incomplete}: the machine ran far slower than the journeys need, so ${route} is not checked rather than compared on fewer of them` });
	const plain = explored.journeys;
	const recorded = plain.map((j) => j.expected);
	const [again, next] = await profiled(route, `replay ${plain.length} journeys old and new`, () => Promise.all([cached ? cached.runs[1]! : replayAll(browser, drawnSide(run.old), route, viewport, plain, keptReplays(run, `second old replay${on}`)), newReplays(browser, run, front, route, viewport, plain, `new replay${on}`)]));
	const runs = cached?.runs ?? [recorded, again];
	// A third old run, for the journeys whose two old runs differed: the others agree, and their second run stands for the third.
	const differing = plain.flatMap((_, j) => (JSON.stringify(recorded[j], unframed) !== JSON.stringify(again[j], unframed) ? [j] : []));
	if (!cached && differing.length) {
		const third = await profiled(route, `third old replay of ${differing.length} journeys`, () => replayAll(browser, run.old, route, viewport, differing.map((j) => plain[j]!), keptReplays(run, `third old replay${on}`)));
		runs.push(plain.map((_, j) => (differing.includes(j) ? third[differing.indexOf(j)]! : again[j]!)));
	}
	const tail = await journeysTail(browser, run, route, viewport, front, explored, runs, next, cached, (mine) => (!cached && loads.length && clientOnly(mine) ? store?.write('journeys', run.old, key, loads, mine) : undefined), on);
	return withDrawnReplays(browser, route, viewport, front, tail);
}

/** The port's replays with the drawn seed of the journeys whose old runs hold a value drawn at random (journeys-compare.ts drawnJourneys). */
async function withDrawnReplays(browser: Browser, route: string, viewport: Viewport, front: SideEnv, row: JourneysRow): Promise<JourneysRow> {
	const plain = row.explored.journeys;
	const drawn = front.freeze ? drawnJourneys(row.runs, plain.length) : [];
	if (!drawn.length) return row;
	const replays = await profiled(route, `replay ${drawn.length} journeys new with the drawn seed`, () => replayAll(browser, drawnSide(front), route, viewport, drawn.map((j) => plain[j]!)));
	return { ...row, nextDrawn: drawn.map((j, i) => [j, replays[i]!] as const) };
}

/** The new page's replays of the route's journeys: those whose controls and code are as they were taken back when reuse is on (journey-reuse.ts). */
const newReplays = (browser: Browser, run: Run, front: SideEnv, route: string, viewport: Viewport, journeys: readonly Journey[], what: string) => {
	const keep = keptReplays(run, what);
	return run.journeyReuse ? replayReusing(browser, front, route, viewport, journeys, run.journeyReuse, (rest) => replayAll(browser, front, route, viewport, rest, keep)) : replayAll(browser, front, route, viewport, journeys, keep);
};

/** The journeys that end the session or delete, the unreachable controls, the pages the new journeys reached and the theme cycles in dark mode, after the replays. */
async function journeysTail(browser: Browser, run: Run, route: string, viewport: Viewport, front: SideEnv, explored: Exploration, runs: RunResults[], next: RunResults, cached?: OldJourneys, keep?: (mine: OldJourneys) => Promise<void> | undefined, on = ''): Promise<JourneysRow> {
	const plain = explored.journeys;
	const risky = explored.deferred.map((d) => d.journey);
	const unit = tailUnit(run, on, { plain, risky });
	const [oldRisky, newRisky] = risky.length ? await unit('session-ending replays', () => profiled(route, 'session-ending replays', () => Promise.all([cached ? cached.oldRisky : replayDestructive(browser, run.old, route, viewport, risky), replayDestructive(browser, front, route, viewport, risky)]))) : [[], []];
	// Sent, a delete cannot be done twice; held back, it can, and a second run shows what varies.
	const oldRiskyAgain = cached ? cached.oldRiskyAgain : risky.length && !run.old.sendWrites ? await unit('second old session-ending replays', () => profiled(route, 'session-ending replays', () => replayDestructive(browser, run.old, route, viewport, risky))) : oldRisky;
	await keep?.({ explored, runs, oldRisky, oldRiskyAgain });
	const elements = explored.elements.map((e) => destructiveCoverage(e, explored.deferred, oldRisky));
	const tried = unreachableTried(elements);
	const reachable = await unit('unreachable on new', () => profiled(route, 'unreachable on new', async () => (tried.length ? unreachableAlike(elements, await replayAll(browser, front, route, viewport, tried.map((e) => e.unreachable!.journey))) : [])));
	const doorErrors = [...(await doorPageErrors(browser, run.old, viewport, [...next, ...newRisky]))];
	// A theme toggle starts from the OS colour scheme: its cycles run again with the OS in dark mode, twice on old (what varies there may vary) and once on new.
	const dark = themed(plain);
	const darkOld: SideEnv = { ...run.old, colorScheme: 'dark' };
	const darkRuns = dark.length ? await unit('dark-mode replays', () => profiled(route, 'dark-mode replays', () => Promise.all([Promise.all([replayAll(browser, darkOld, route, viewport, dark), replayAll(browser, darkOld, route, viewport, dark)]), replayAll(browser, { ...front, colorScheme: 'dark' }, route, viewport, dark)]))) : undefined;
	return { explored, runs, next, oldRisky, oldRiskyAgain, newRisky, reachable, doorErrors, ...(darkRuns ? { dark: { olds: darkRuns[0], next: darkRuns[1] } } : {}) };
}


/** A part of a sliced route's journeys (journey-slices.ts): the exploration, one slice's replays, or the slices joined by journey index and the rest observed as an unsliced check does. */
async function slicedJourneys(browser: Browser, run: Run, route: string, viewport: Viewport, front: SideEnv, slicing: Slicing, loaded: { req: string; value: RouteStages['load']['value'] }): Promise<JourneysRow> {
	if (run.oldCache || run.original) throw new Error(`${route}: a sliced check reads no old-side store or dataset`);
	if (slicing.mode === 'explore') {
		const explored = await profiled(route, 'explore old', () => explore(browser, run.old, route, viewport, { ...run.journeys, serves: (path) => isSwitched([route, ...(run.switched ?? [])], path) }));
		await writePlan(slicing.dir, { route, loadReq: loaded.req, load: loaded.value, explored });
		throw new SliceDone('explore', route);
	}
	const { explored } = await readPlan(slicing.dir);
	if (explored.incomplete) {
		if (slicing.mode === 'replay') throw new SliceDone('replay', route);
		throw new InfrastructureError({ cause: 'incomplete', message: `${explored.incomplete}: the machine ran far slower than the journeys need, so ${route} is not checked rather than compared on fewer of them` });
	}
	const plain = explored.journeys;
	if (slicing.mode === 'replay') {
		const { at, of } = slicing.slice!;
		const journeys = sliceJourneys(plain.length, at, of);
		const mine = journeys.map((j) => plain[j]!);
		const [again, next] = await profiled(route, `replay ${mine.length} journeys old and new`, () => Promise.all([replayAll(browser, run.old, route, viewport, mine), replayAll(browser, front, route, viewport, mine)]));
		const differing = mine.flatMap((j, i) => (JSON.stringify(j.expected, unframed) !== JSON.stringify(again[i], unframed) ? [i] : []));
		const third = differing.length ? await profiled(route, `third old replay of ${differing.length} journeys`, () => replayAll(browser, run.old, route, viewport, differing.map((i) => mine[i]!))) : [];
		await writePart(slicing.dir, { route, at, of, journeys, again, next, third: differing.map((i, k) => [journeys[i]!, third[k]!] as const) });
		throw new SliceDone('replay', route);
	}
	const rounds = joinRounds(plain.length, await readParts(slicing.dir));
	const runs: RunResults[] = [plain.map((j) => j.expected), rounds.again, ...(rounds.third ? [rounds.third] : [])];
	return journeysTail(browser, run, route, viewport, front, explored, runs, rounds.next);
}

/** The new side's half of the journeys row, against the original's stored exploration and replays. */
async function storedJourneys(browser: Browser, run: Run, route: string, viewport: Viewport, front: SideEnv, stored: OriginalJourneys): Promise<JourneysRow> {
	const { explored, runs, oldRisky, oldRiskyAgain } = stored;
	if (explored.incomplete) throw new InfrastructureError({ cause: 'incomplete', message: `${explored.incomplete}: the original's dataset holds an exploration the time cap ended, so ${route} is not checked` });
	const plain = explored.journeys;
	const next = await profiled(route, `replay ${plain.length} journeys new`, () => newReplays(browser, run, front, route, viewport, plain, 'new replay'));
	const risky = explored.deferred.map((d) => d.journey);
	const unit = tailUnit(run, '', { plain, risky });
	const newRisky = risky.length ? await unit('new session-ending replays', () => profiled(route, 'session-ending replays', () => replayDestructive(browser, front, route, viewport, risky))) : [];
	const elements = explored.elements.map((e) => destructiveCoverage(e, explored.deferred, oldRisky));
	const tried = unreachableTried(elements);
	const reachable = await unit('unreachable on new', () => profiled(route, 'unreachable on new', async () => (tried.length ? unreachableAlike(elements, await replayAll(browser, front, route, viewport, tried.map((e) => e.unreachable!.journey))) : [])));
	const doorErrors = [...(await doorPageErrors(browser, run.old, viewport, [...next, ...newRisky]))];
	const dark = themed(plain);
	const darkOld: SideEnv = { ...run.old, colorScheme: 'dark' };
	// Dark-mode replays the dataset lacks are observed live, twice, as without it.
	const darkOlds = dark.length ? (stored.dark ? [...stored.dark] : await unit('old dark-mode replays', () => profiled(route, 'dark-mode replays', () => Promise.all([replayAll(browser, darkOld, route, viewport, dark), replayAll(browser, darkOld, route, viewport, dark)])))) : undefined;
	const darkNext = dark.length ? await unit('new dark-mode replays', () => profiled(route, 'dark-mode replays', () => replayAll(browser, { ...front, colorScheme: 'dark' }, route, viewport, dark))) : undefined;
	return withDrawnReplays(browser, route, viewport, front, { explored, runs: [...runs], next, oldRisky, oldRiskyAgain, newRisky, reachable, doorErrors, ...(darkNext && darkOlds ? { dark: { olds: darkOlds, next: darkNext } } : {}) });
}

/** What the judge reads of the run's configuration for one route. */
function routeContext(run: Run, route: string, role: string | undefined, options: Pick<CheckOptions, 'viewports' | 'locales'>, light: boolean): RouteContext {
	return {
		route,
		...(role ? { role } : {}),
		viewports: options.viewports ?? VIEWPORTS,
		locales: options.locales ?? [],
		light,
		origins: { old: run.old.origin, new: run.new.origin },
		frozen: run.frozen,
		...(run.source ? { source: run.source } : {}),
		writes: { old: run.old, new: run.new },
		...(run.old.routing ? { oldRouting: run.old.routing } : {}),
		stages: routeStages(run),
		span: (part, work) => profiled(route, part, work),
		reached: (result) => void reached(route, result),
		total: (parts) => void (stepsOf(route).total = parts),
		closed: () => Boolean(run.old.scope?.closed),
	};
}

/** A sliced route's journeys are explored and replayed across jobs in Chromium alone, so its other engines have no journeys to judge. */
export const SLICED_ENGINES = "this route's journeys are checked in slices across jobs, and the slices run in Chromium only";

const routeStages = (run: FeelingRun): RouteContext['stages'] => ({ ...(run.engines ? { engines: { names: ENGINES.filter((e) => run.engines![e]), ...(run.slicing ? { notRun: SLICED_ENGINES } : {}) } } : {}), ...(run.enginePass ? { enginePass: run.enginePass } : {}), ...(run.original ? { original: { originalId: run.original.manifest.originalId, conditionsId: run.original.manifest.conditionsId } } : {}), probes: Boolean(run.probes), ...(run.controls ? { controls: { webkit: Boolean(run.controls.webkit) } } : {}), busyCpu: Boolean(run.busyCpu), ...(run.motion ? { motion: run.motion } : {}), responsiveness: Boolean(run.responsiveness), embeds: Boolean(run.embeds), ...(run.inventory ? { inventory: run.inventory } : {}), ...(run.behaviours ? { behaviours: true } : {}), ...(run.media ? { media: true } : {}), ...(run.shortcuts ? { shortcuts: true } : {}), ...(run.longPress ? { longPress: true } : {}), ...(run.reentry ? { reentry: true } : {}), ...(run.layerDrag ? { layerDrag: true } : {}), ...(run.feel ? { feel: true } : {}), ...(run.touch ? { touch: true } : {}) });

/** The dataset holds the route, observed: a route it lacks, or could not observe when it was produced, is observed live. */
function storedRoute(dataset: Dataset, route: string): boolean {
	if (!dataset.has(route)) return false;
	try {
		originalRoute(dataset, route);
		return true;
	} catch (error) {
		if (error instanceof DatasetError) return false;
		throw error;
	}
}

/** The run without its dataset, for a route the dataset lacks, which the caller is told of so a later run can record it. */
function liveRun(run: Run, route: string, options: Pick<CheckOptions, 'onDatasetMiss'>): Run {
	options.onDatasetMiss?.(route);
	const { original: _, ...live } = run;
	return live;
}

/** OLD's captures of the route, so a record run can save what OLD fetched. */
const oldCaptures = new WeakMap<RouteResult, RouteCapture>();

/** Checks one route as one role, its rows in `log`: a bot wall stops it, a different access decision is reported without comparing two different pages. */
async function liveRouteCheck(browser: Browser, given: Run, route: string, role: string | undefined, logins: readonly string[], options: CheckOptions, light: boolean, log: RouteLog): Promise<RouteResult> {
	const run = given.original && !storedRoute(given.original, route) ? liveRun(given, route, options) : given;
	// A table the dataset lacks for the route, or journeys explored under other owners, is observed live and listed for a later production.
	if (run.original && datasetGaps(run.original, route, ownersDigest(run.owners ?? [])).length) options.onDatasetMiss?.(route);
	const walls = { old: [] as WallHit[], new: [] as WallHit[] };
	// With reuse on, what the new app's server answers the page's own GETs from script is kept by URL, so a later check reuses nothing once an answer changed.
	const scope = given.old.scope;
	const open = () => !scope?.closed;
	const cont = options.continueDir && !options.slicing && !options.data ? new Continuation(options.continueDir, route, { role: role ?? null, flags: stageFlags(options, run, role, light) }, open) : undefined;
	const answered = options.stageReuse || cont ? new Map<string, string>(cont ? await cont.answers() : []) : undefined;
	const store = stageStore(run, route, role, options, light);
	const journeyReuse = store && options.stageReuse?.closures ? journeysKept(store, options.stageReuse, route, stageFlags(options, run, role, light)) : undefined;
	const watched: Run = { ...run, old: { ...run.old, walls: walls.old }, new: { ...run.new, walls: walls.new, ...(answered ? { answered } : {}) }, ...(journeyReuse ? { journeyReuse } : {}), ...(cont ? { continuation: cont } : {}) };
	let passed = false;
	const seen: { loaded?: RouteStages['load']['value'] } = {};
	const produced = liveProducers(browser, run, watched, walls, route, options.viewports ?? VIEWPORTS, logins, seen);
	// A kept page-load row stands for a load this check made: later stages read its captures, as after the dataset's loads.
	const adopt = async (value: RouteStages['load']['value']) => {
		seen.loaded = value;
		for (const page of value.olds.flatMap((o) => Object.values(o.pages))) shareAnswers(page.network?.records ?? [], watched.old.origin);
		if (watched.new.liveCounts) await learnLiveCounts(value.olds, watched.new.liveCounts);
	};
	// At the route's time limit, the stages that finished are kept for later runs, and with a continue dir its next part takes them back.
	if (scope && (store || cont))
		cuts.set(scope, async () => {
			if (answered) await cont?.keepAnswers(answered);
			if (store) await store.commitFinished(answered);
			return cont?.end('limit');
		});
	const continued = cont ? continuing(produced, cont, adopt) : produced;
	const judged = await roleCheck(recording(store ? reusing(continued, store, adopt, open) : continued, log), { ...routeContext(run, route, role, options, light), passed: () => void (passed = true) });
	const result = answered?.size ? { ...judged, answered: Object.fromEntries([...answered].sort(([a], [b]) => (a < b ? -1 : 1))) } : judged;
	const old = seen.loaded?.olds[0];
	if (passed && old) oldCaptures.set(result, old);
	if (store && !given.old.scope?.closed) {
		const kept = await store.commit(result, answered);
		const journeys = journeyReuse && kept ? await keepJourneys(journeyReuse) : 0;
		stageTallies.set(result, store.tally);
		const tallies = options.stageReuse?.tallies;
		if (tallies) await writeTally(tallies, route, role, store.tally, await store.usable());
		const controls = journeyReuse && journeyReuse.tally.taken + journeyReuse.tally.replayed ? `; journeys on the new page: ${journeyReuse.tally.taken} taken back, ${journeyReuse.tally.replayed} replayed` : '';
		process.stderr.write(`${stageLine(route, store.tally)}${controls}${kept ? `; kept ${kept} row${kept === 1 ? '' : 's'}${journeys ? ` and ${journeys} journey${journeys === 1 ? '' : 's'}` : ''}` : ''}\n`);
	}
	if (cont && open()) {
		const earlier = cont.earlier.length;
		const parts = await cont.end('verdict');
		if (earlier) {
			process.stderr.write(`--continue: ${route}: ${continuedText(parts)}\n`);
			log.record({ stage: 'continued', req: '', value: parts });
			return { ...result, continued: parts };
		}
	}
	return result;
}

/** What to keep when a route's check is stopped at its time limit, by the route's scope: its finished stages, and its next part's start. */
const cuts = new WeakMap<Scope, () => Promise<Continued | undefined>>();

/** The route's journeys kept control by control, beside its stage rows, under the journeys stage's code and the run's flags. */
function journeysKept(store: RouteStageStore, reuse: StageReuseOptions, route: string, flags: unknown): JourneyReuse | undefined {
	const code = reuse.code.get('journeys');
	if (!code || !reuse.closures) return undefined;
	const runs = reuse.modules?.get(route);
	return { dir: join(routeDir(reuse.dir, route), 'journeys'), base: `${code}\0${route}\0${digest(flags)}`, closures: reuse.closures, ...(runs ? { runs } : {}), usable: () => store.usable(), tally: { taken: 0, replayed: 0 }, pending: [] };
}

/** What each route's check took from kept stage rows, for the audit. */
const stageTallies = new WeakMap<RouteResult, StageTally>();

export const stageLine = (route: string, tally: StageTally) => `--reuse: ${route}: ${tally.reused.length} stage row${tally.reused.length === 1 ? '' : 's'} reused, ${tally.observed.length} observed${tally.observed.length ? ` (${[...new Set(tally.observed)].join(', ')})` : ''}`;

// Options that are not what a route's rows are observed with: the run's own bookkeeping, what only the judge or the run-level
// stages read, and the route list, which a route's own rows do not depend on.
const NOT_FLAGS: ReadonlySet<string> = new Set(['routes', 'browser', 'endpoints', 'redirects', 'unchecked', 'accepted', 'automaticOff', 'concurrency', 'progress', 'navigation', 'load', 'timeoutMs', 'coverage', 'partial', 'templates', 'layoutSurvey', 'writeLayoutSurvey', 'cacheDir', 'artifactsDir', 'onRoute', 'resumed', 'observations', 'onDatasetMiss', 'authStateDir', 'stageReuse', 'runStageReuse', 'audit', 'continueDir']);

/**
 * What a route's stage rows are observed with, besides its served state and each stage's code: every option not in NOT_FLAGS
 * (an option added later counts until it is listed there), the original's dataset by its ids, how the route is checked
 * (its role, a template group's lighter member or not) and what the run worked out for every route (layout owners).
 */
export function stageFlags(options: CheckOptions, run: Pick<Run, 'owners'>, role: string | undefined, light: boolean): unknown {
	const plain = (value: unknown): unknown => {
		if (typeof value === 'function') return '(function)';
		if (value === null || typeof value !== 'object' || Buffer.isBuffer(value)) return value;
		if (Array.isArray(value)) return value.map(plain);
		if (value instanceof Map) return [...value].map(([k, v]) => [plain(k), plain(v)]);
		if (value instanceof Set) return [...value].map(plain);
		const proto = Object.getPrototypeOf(value);
		if (proto !== Object.prototype && proto !== null) return `(${proto?.constructor?.name ?? 'object'})`;
		return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
	};
	const given = Object.fromEntries(Object.entries(options).filter(([k]) => !NOT_FLAGS.has(k) && k !== 'original').map(([k, v]) => [k, plain(v)]));
	return { given, original: options.original ? { originalId: options.original.manifest.originalId, conditionsId: options.original.manifest.conditionsId } : null, role: role ?? null, light, owners: run.owners ?? [] };
}

/** The route's kept stage rows, when this check keeps them: an anonymous check of a route with a served state, not sliced and not on recorded data. */
function stageStore(run: Run, route: string, role: string | undefined, options: CheckOptions, light: boolean): RouteStageStore | undefined {
	const reuse = options.stageReuse;
	// A route the audit checks again because it was reused whole is checked in full, nothing reused.
	if (!reuse || options.slicing || options.data || (role && role !== ANONYMOUS) || options.audit?.whole.has(route)) return undefined;
	const base = routeBase(reuse, route, stageFlags(options, run, role, light));
	return base ? new RouteStageStore({ ...reuse, dir: join(routeDir(reuse.dir, route), 'rows') }, base, undefined, fetchAnswer(run.new.origin, run.new.headers ?? {})) : undefined;
}

/** The parts of each route's check that have finished, the ones running and how many it was going to run: what a timed-out route reports. */
const routeSteps = new Map<string, { readonly done: { readonly name: string; readonly ms: number }[]; readonly running: Set<string>; total: number; stages: number; latest?: RouteResult }>();
const stepsOf = (route: string) => routeSteps.get(route) ?? routeSteps.set(route, { done: [], running: new Set(), total: 0, stages: 0 }).get(route)!;
// Which route's timed part encloses the code running now: a part timed inside another is not one of the route's stages.
const enclosing = new AsyncLocalStorage<string>();

/** How far a route's check got: "steps done 2 of 6 (load both sides, forced states; running: journeys)". */
export function stepsDone(route: string): string {
	const s = stepsOf(route);
	const running = [...s.running];
	return `steps done ${s.stages} of ${Math.max(s.total, s.stages + running.length)}${s.done.length || running.length ? ` (${s.done.map((d) => d.name).join(', ')}${running.length ? `${s.done.length ? '; ' : ''}running: ${running.join(', ')}` : ''})` : ''}`;
}

/** The route's result as far as its check has got: what a route stopped at --timeout still reports. */
export function reached(route: string, result: RouteResult): RouteResult {
	stepsOf(route).latest = result;
	return result;
}

// MARKLESS_MIGRATE_PROFILE=1 prints how long each part of a route's check took, on stderr.
export async function profiled<T>(route: string, part: string, work: () => Promise<T>): Promise<T> {
	const steps = stepsOf(route);
	const stage = enclosing.getStore() !== route;
	steps.running.add(part);
	const started = Date.now();
	try {
		return await enclosing.run(route, work);
	} finally {
		steps.running.delete(part);
		steps.done.push({ name: part, ms: Date.now() - started });
		if (stage) steps.stages++;
		profileLine(route, part, Date.now() - started);
	}
}

/** A part timed outside the route's own check (Lighthouse, slow network), as a profile line only. */
function profileLine(route: string, part: string, ms: number): void {
	if (process.env.MARKLESS_MIGRATE_PROFILE) process.stderr.write(`[profile] ${route} ${part}: ${(ms / 1000).toFixed(1)} s\n`);
}

/** What OLD's journeys recorded: the exploration and every replay of it. */
interface OldJourneys {
	readonly explored: Exploration;
	readonly runs: RunResults[];
	readonly oldRisky: RunResults;
	readonly oldRiskyAgain: RunResults;
}

/** OLD's journeys made no request to an app and wrote nothing: what they did is the page's own code, which the page-load fingerprint covers. */
function clientOnly(o: OldJourneys): boolean {
	return [...o.runs, o.oldRisky, o.oldRiskyAgain].every((r) => r.every((steps) => steps.every((step) => !step.requests.length && !step.writes?.length && !step.door)));
}

/** Writes go out only when both apps are staging or on this machine; otherwise both are held back, so they compare alike. */
export function writesAllowed(options: Pick<CheckOptions, 'oldOrigin' | 'newOrigin' | 'staging'>): boolean {
	return (Boolean(options.staging?.old) || isLoopback(options.oldOrigin)) && (Boolean(options.staging?.new) || isLoopback(options.newOrigin));
}

async function replayRoute(run: Run, dir: string, route: string, shared: Promise<{ set: string; responses: readonly NetworkRecord[] }>): Promise<{ run: Run; failures: Failure[] }> {
	const recording = await readRecording(dir, route);
	if (!recording) {
		return { run, failures: [{ route, dimension: 'network', check: 'recorded data', expected: `a recording in ${dir}`, actual: 'none for this route', hint: HINTS.dataMissing }] };
	}
	const replay = { set: randomUUID(), responses: [...recording.responses, ...restRecords(recording.live)], shared: await shared, ...(recording.live ? { live: recording.live } : {}) };
	const next: Run = { ...run, old: { ...run.old, replay }, new: { ...run.new, replay } };
	const failures: Failure[] = [];
	if (replay.responses.some((r) => r.side === 'server')) {
		// The database's REST answers are offered to a server that reads them; one that does not run the recorder only fails a recording of its own requests.
		const recordedServer = recording.responses.some((r) => r.side === 'server');
		for (const [label, env] of [['old', next.old], ['new', next.new]] as const) {
			if (!(await pushRecording(env)) && recordedServer) failures.push({ route, dimension: 'network', check: `recorded server responses on ${label.toUpperCase()}`, expected: 'served by the request recorder in the server', actual: 'the server does not run the request recorder, so it fetched live data', hint: HINTS.networkRecorder });
		}
	}
	return { run: next, failures };
}

/** The navigation check moves between the checked routes, so on replay it is served every route's recording at once. */
async function navigationRun(run: Run, data: CheckOptions['data'], routes: readonly string[]): Promise<Run> {
	if (data?.mode !== 'replay') return run;
	const recordings = (await Promise.all(routes.map((route) => readRecording(data.dir, route)))).filter((r) => r !== undefined);
	const merged = mergeRecordings(recordings);
	const replay = { set: randomUUID(), responses: [...merged.responses, ...restRecords(merged.live)], ...(merged.live ? { live: merged.live } : {}) };
	const next: Run = { ...run, old: { ...run.old, replay }, new: { ...run.new, replay } };
	if (replay.responses.some((r) => r.side === 'server')) await Promise.all([pushRecording(next.old), pushRecording(next.new)]);
	return next;
}

/** Default per route check: ten minutes, or five journey budgets when the budget is raised. */
/** What the embed step may add to a route's check: its embeds pictured in every state and scheme, then activated. */
export const EMBED_STEP_BUDGET_MS = 600_000;

export function routeTimeout(options: Pick<CheckOptions, 'timeoutMs' | 'journeys' | 'embeds'>): number {
	return options.timeoutMs ?? Math.max(1_800_000, 5 * (options.journeys?.budgetMs ?? DEFAULT_JOURNEY_BUDGET_MS)) + (options.embeds ? EMBED_STEP_BUDGET_MS : 0);
}

/** Runs one route's check under a deadline: past it, every page the check opened is closed and the route is reported as an infrastructure failure. */
export async function withDeadline(route: string, run: Run, ms: number, work: (run: Run) => Promise<RouteResult>, log?: RouteLog): Promise<RouteResult> {
	routeSteps.delete(route);
	const began = Date.now();
	const scope = new Scope();
	const task = work({ ...run, old: { ...run.old, scope }, new: { ...run.new, scope } });
	task.catch(() => {});
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<'late'>((done) => (timer = setTimeout(() => done('late'), ms)));
	try {
		const first = await Promise.race([task, late, scope.broken]);
		if (first instanceof Error) {
			// The checker broke answering one of the route's requests: this route stops with why, its finished steps' findings
			// kept, and the shard goes on to its next route.
			const found = stepsOf(route).latest?.failures ?? [];
			const steps = stepsDone(route);
			routeSteps.delete(route);
			log?.seal();
			await scope.close();
			await Promise.race([task.catch(() => {}), new Promise((done) => setTimeout(done, 10_000))]);
			const result = stopped(route, new Error(`the checker could not answer a request of the page (${steps}): ${first.message.split('\n')[0]}`), [run.old.origin, run.new.origin]);
			return { ...result, failures: [...found, ...result.failures], ok: false };
		}
		if (first !== 'late') {
			const timing = { ms: Date.now() - began, steps: [...stepsOf(route).done] };
			log?.record({ stage: 'timing', req: '', value: timing });
			const timed = { ...first, timing };
			routeSteps.delete(route);
			if (oldCaptures.has(first)) oldCaptures.set(timed, oldCaptures.get(first)!);
			return timed;
		}
	} finally {
		clearTimeout(timer);
	}
	log?.seal();
	// A route whose pages were all answered right up to the deadline is not a network failure: it took longer to check than --timeout allows.
	const window = Math.min(30_000, ms / 2);
	const stalled = scope.stalled(window);
	const answers = [scope.sinceAnswer(run.old.origin), scope.sinceAnswer(run.new.origin)];
	const lastAnswer = answers.every((a) => a !== undefined) ? Math.max(...(answers as number[])) : undefined;
	const failedLately = scope.failed > 0 && Date.now() - scope.failed < window;
	const steps = stepsDone(route);
	// What the finished steps found stands: a route stopped part way is reported with them, the stop beside them.
	const found = stepsOf(route).latest?.failures ?? [];
	routeSteps.delete(route);
	await scope.close();
	await Promise.race([task.catch(() => {}), new Promise((done) => setTimeout(done, 10_000))]);
	const continued = await cuts.get(scope)?.();
	cuts.delete(scope);
	const part = continued?.parts.at(-1);
	// A part that kept a stage or a unit of work moved the route on: the next part takes it from there. One that kept nothing
	// stopped inside a stage that alone takes longer than the limit, which a later part would only stop in again.
	if (continued && part && part.rows + part.units > 0) {
		const result = deadlineResult(route, { infrastructure: { cause: CONTINUES, message: `continues in a later part: part ${continued.parts.length} stopped at its ${Math.round(ms / 1000)} s limit, ${steps}; it kept ${part.rows} stage row${part.rows === 1 ? '' : 's'} and ${part.units} unit${part.units === 1 ? '' : 's'} of work${continued.split.length ? ` (split by its own units of work: ${continued.split.join('; ')})` : ''}` } }, found);
		log?.record({ stage: 'deadline', req: '', value: { infrastructure: result.infrastructure } }, true);
		log?.record({ stage: 'continued', req: '', value: continued }, true);
		return { ...result, continued };
	}
	const stuck = part ? `; continuing cannot finish it: part ${continued!.parts.length} kept no stage and no unit of work within the limit, so what it was running does not fit the limit even alone` : '';
	// A request left waiting, one failing, or an app that never answered is the servers' doing; a long part that sends no request (journeys deciding, a busy-CPU lane) is the check's own time.
	const answering = lastAnswer !== undefined && lastAnswer < window ? `both apps were still answering (each answered within ${(lastAnswer / 1000).toFixed(1)} s of it stopping)` : `both apps had answered and no request was waiting or had failed (the last answer ${Math.round((lastAnswer ?? 0) / 1000)} s before it stopped)`;
	const deadline: Deadline =
		stalled || failedLately || lastAnswer === undefined
			? { infrastructure: { cause: 'check timeout', message: `incomplete: timed out after ${Math.round(ms / 1000)} s, ${steps}${stuck}: ${stalled ? `${stalled.url} had waited ${Math.round((Date.now() - stalled.at) / 1000)} s for an answer` : failedLately ? 'a request failed just before it stopped' : 'an app never answered its pages'}` } }
			: { failure: { route, dimension: 'http', check: 'the check of this route', expected: 'the check runs to the end', actual: `incomplete: timed out after ${Math.round(ms / 1000)} s, ${steps}${stuck}; ${answering}`, hint: HINTS.checkOutOfTime } };
	log?.record({ stage: 'deadline', req: '', value: deadline }, true);
	const result = deadlineResult(route, deadline, found);
	if (!continued) return result;
	log?.record({ stage: 'continued', req: '', value: continued }, true);
	return { ...result, continued };
}

export { CONTINUES };

async function deniedPage(env: SideEnv, http: HttpCapture): Promise<boolean> {
	if (http.status !== 200) return false;
	const url = new URL(http.chain.at(-1)!.url, env.origin);
	const response = await request(url, { headers: tagHeaders(env) }).catch(() => undefined);
	return response ? saysDenied(await bodyText(response, url).catch(() => '')) : false;
}

async function signInAs(browser: Browser, base: Run, role: string, spec: RoleSpec, auth: AuthConfig, stateDir: string | undefined): Promise<{ run?: Run; login: LoginResult }> {
	const route = auth.loginRoute ?? loginRoutes(auth)[0] ?? '(login)';
	const states: Partial<Record<'old' | 'new', StorageState>> = {};
	const failures: Failure[] = [];
	for (const side of ['old', 'new'] as const) {
		try {
			states[side] = await signIn(browser, base[side], side, role, spec, auth.dir);
			if (stateDir) await saveState(stateDir, role, side, states[side]!);
		} catch (error) {
			failures.push({ route, role, dimension: 'auth', check: `signing in as ${role} on ${side.toUpperCase()}`, expected: 'the login script completes', actual: (error as Error).message, hint: side === 'old' ? HINTS.loginOld : HINTS.loginNew });
		}
	}
	if (!states.old) return { login: { role, ok: false, failures, cookies: { old: [], new: [] } } };
	const saved = (side: 'old' | 'new') => (typeof spec.storageState === 'string' ? spec.storageState : spec.storageState?.[side]);
	const fresh = (side: 'old' | 'new') => (spec.login?.length && !saved(side) ? { signIn: () => signIn(browser, base[side], side, role, spec, auth.dir) } : {});
	const compared = states.new ? compareLogin(role, route, states.old, states.new, base.old.origin, base.new.origin) : undefined;
	const all = [...failures, ...(compared?.failures ?? [])];
	return {
		run: { ...base, old: { ...base.old, storageState: states.old, ...fresh('old') }, new: { ...base.new, ...(states.new ? { storageState: states.new, ...fresh('new') } : {}) } },
		login: { role, ok: all.length === 0, failures: all, cookies: compared?.cookies ?? { old: [], new: [] } },
	};
}

async function surveyLayout(browser: Browser, run: Run, routes: readonly string[], options: CheckOptions): Promise<SurveyRow[]> {
	const viewport = (options.viewports ?? VIEWPORTS)[0]!;
	// A survey that fails once is tried again: an empty survey hands its route's shared controls to another route.
	return pool(routes, options.concurrency ?? DEFAULT_CONCURRENCY, (route) =>
		survey(browser, run.old, route, viewport)
			.catch(() => survey(browser, run.old, route, viewport))
			.then((found): SurveyRow => ({ route, ...found }), (): SurveyRow => ({ route, layout: [], own: 0, failed: true })),
	);
}

async function launchedTogether(launches: [Promise<Browser>, Promise<Browser>], kept?: Browser): Promise<[Browser, Browser]> {
	const settled = await Promise.allSettled(launches);
	const failed = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
	if (!failed) return settled.map((r) => (r as PromiseFulfilledResult<Browser>).value) as [Browser, Browser];
	await Promise.all(settled.map((r) => (r.status === 'fulfilled' && r.value !== kept ? r.value.close() : undefined)));
	throw failed.reason;
}

export async function runCheck(options: CheckOptions): Promise<Report> {
	const startedAt = new Date().toISOString();
	resetSharedAnswers();
	if (options.original) {
		const role = options.auth ? undefined : null;
		if (role === undefined) throw new Error('--original reads an anonymous original: leave out --auth');
		const want = conditionsId(originalConditions(options));
		if (options.original.manifest.conditionsId !== want) throw new Error(`the original's dataset was produced under other conditions than this check's (${options.original.manifest.conditionsId.slice(0, 12)}, this check ${want.slice(0, 12)})`);
		offerAnswers(originalAnswers(options.original, options.routes));
	}
	if (options.slicing && (options.routes.length !== 1 || options.original || options.auth || options.data)) throw new Error('a sliced check checks one route, anonymous, with no --original or --data');
	if (options.enginePass && (options.only || options.slicing || options.behaviourEngines?.length || options.writeLayoutSurvey)) throw new Error('--engine-pass is a run of its own: leave out --only, --slices, --behaviour-engine and --write-layout-survey');
	// A browser of the check's own is launched again if it dies, and the route it died under checked once more; a given one is the caller's.
	const relaunched = options.browser ? undefined : await new Relauncher<Browser>(() => chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] }).then(closedOnExit), (line) => void process.stderr.write(`${line}\n`)).start();
	const browser = options.browser ?? relaunched!.shared;
	const freeze: FreezeOptions | false = options.freeze === false ? false : { ...DEFAULT_FREEZE, ...options.freeze };
	// What the frozen pages read from Date.now is the clock's, not a value the seed draws (noise.ts).
	stillClock(freeze ? freeze.time : undefined);
	const bypass = { ...(options.headers ? { headers: options.headers } : {}), ...(options.cookies?.length ? { cookies: options.cookies } : {}), ...(options.userAgent ? { userAgent: options.userAgent } : {}) };
	const dataHosts = clientHosts(options.source?.clients ?? []);
	const shared = { freeze, block: blocker(options.block), sendWrites: writesAllowed(options), writeFacts: options.source?.writes ?? [], ...(options.data ? { renderFresh: true } : {}), ...(dataHosts.size ? { dataHosts } : {}), ...(options.serverClock && freeze ? { serverClock: true } : {}), ...bypass };
	const artifacts = options.artifactsDir ? new RouteArtifacts(options.artifactsDir, options.oldOrigin) : undefined;
	const oldCache = options.cacheDir && !options.original && !options.slicing ? new OldCache(join(options.cacheDir, 'old'), { block: options.block ?? null }) : undefined;
	// Another engine's original is not in the dataset: its journeys are kept in the old-side store whether or not Chromium's come from the dataset.
	const engineCache = oldCache ?? (options.cacheDir && !options.slicing && (options.enginePass || options.behaviourEngines?.length) ? new OldCache(join(options.cacheDir, 'old'), { block: options.block ?? null }) : undefined);
	// A browser that did not start closes the ones that did, or they keep the process alive after the error.
	let webkitBrowser: Browser | undefined;
	let laneBrowsers: [Browser, Browser] | undefined;
	let touchWebkit: Browser | undefined;
	let engines: { readonly browsers: Partial<Record<Engine, Browser>>; readonly own: readonly Browser[] } | undefined;
	// An engine's own pass runs none of Chromium's stages, so it starts only that engine's browser.
	const pass = options.enginePass;
	try {
		webkitBrowser = options.controls?.webkit && !options.writeLayoutSurvey && !pass ? await webkit.launch().then(closedOnExit, (error: Error) => {
			throw new Error(`control parity compares pop-up places in WebKit, which did not start (${error.message.split('\n')[0]}): install it with \`npx playwright install webkit\`, or leave out --control-webkit`);
		}) : undefined;
		touchWebkit = options.touch && (options.touch.profiles ?? ['iphone']).includes('iphone') && !options.writeLayoutSurvey && !pass ? (webkitBrowser ?? (await webkit.launch().then(closedOnExit, (error: Error) => {
			throw new Error(`taps are checked on an iPhone in WebKit, which did not start (${error.message.split('\n')[0]}): install it with \`npx playwright install webkit\`, or leave out the iPhone with --touch android`);
		}))) : undefined;
		laneBrowsers = options.busyCpu && !options.writeLayoutSurvey && !pass ? await launchedTogether([firefox.launch().then(closedOnExit), webkitBrowser ? Promise.resolve(webkitBrowser) : webkit.launch().then(closedOnExit)], webkitBrowser).catch((error: Error) => {
			throw new Error(`the busy-CPU lane uses Firefox and WebKit, which did not start (${error.message.split('\n')[0]}): install them with \`npx playwright install firefox webkit\`, or leave out --busy-cpu`);
		}) : undefined;
		const asked = pass ? [pass] : options.behaviourEngines;
		engines = asked?.length && !options.writeLayoutSurvey && !options.only ? await launchEngines(asked, { firefox: laneBrowsers?.[0], webkit: webkitBrowser ?? laneBrowsers?.[1] ?? touchWebkit }) : undefined;
	} catch (error) {
		await relaunched?.close();
		await webkitBrowser?.close();
		if (touchWebkit !== webkitBrowser) await touchWebkit?.close();
		await laneBrowsers?.[0].close();
		if (!webkitBrowser) await laneBrowsers?.[1].close();
		throw error;
	}
	const base: Run = { ...(options.slicing ? { slicing: options.slicing } : {}), ...(options.original ? { original: options.original, ...(options.originalBuild ? { originalBuild: options.originalBuild } : {}) } : {}), old: defaultEnv(options.oldOrigin, { ...shared, ...(options.oldRouting ? { routing: options.oldRouting } : {}) }), new: defaultEnv(options.newOrigin, { ...shared, liveCounts: new Map<string, string>() }), frozen: Boolean(freeze), ...(oldCache ? { oldCache } : {}), ...(engineCache ? { engineCache } : {}), ...(options.enginePass ? { enginePass: options.enginePass } : {}), ...(options.responsiveness ? { responsiveness: options.responsiveness } : {}), ...(options.motion ? { motion: options.motion } : {}), ...(options.embeds ? { embeds: { ...options.embeds, claimed: new Map<string, string>() } } : {}), ...(options.probes ? { probes: options.probes } : {}), ...(options.controls ? { controls: { ...options.controls, webkit: webkitBrowser } } : {}), ...(options.touch ? { touch: { ...options.touch, ...(touchWebkit ? { webkit: touchWebkit } : {}) } } : {}), ...(engines ? { engines: engines.browsers } : {}), ...(options.busyCpu && laneBrowsers ? { busyCpu: { ...options.busyCpu, browsers: { chromium: browser, firefox: laneBrowsers[0], webkit: laneBrowsers[1] } } } : {}), ...(options.switched ? { switched: options.switched } : {}), ...(options.inventory ? { inventory: options.inventory } : {}), ...(options.behaviours ? { behaviours: true } : {}), ...(options.media ? { media: true } : {}), ...(options.shortcuts ? { shortcuts: true } : {}), ...(options.longPress ? { longPress: true } : {}), ...(options.reentry ? { reentry: true } : {}), ...(options.layerDrag ? { layerDrag: true } : {}), ...(options.source ? { source: options.source } : {}), ...(options.sourceDirs ? { sourceDirs: options.sourceDirs } : {}) };
	// Not in `base` itself, which is part of every stage's key.
	if (options.feel) Object.assign(base, { feel: { ...options.feel, blocked: blockedHosts(options.block), shared: new Set<string>() } } satisfies Pick<FeelingRun, 'feel'>);
	const auth = options.auth;
	const roles: (string | undefined)[] = auth ? [ANONYMOUS, ...Object.keys(auth.roles)] : [undefined];
	const logins: LoginResult[] = [];
	const loginPaths = auth ? loginRoutes(auth) : [];
	// Only the joining part of a sliced route measures its page load and navigation: the other parts end at the journeys.
	const partial = Boolean(options.slicing && options.slicing.mode !== 'finish');
	const loadPhase = !partial && !options.enginePass && (Boolean(options.load && options.only !== 'embeds') || options.only === 'load');
	const header: RunHeader = {
		old: options.oldOrigin,
		new: options.newOrigin,
		startedAt,
		routes: options.routes,
		endpoints: options.endpoints ?? [],
		redirects: options.redirects ?? [],
		viewports: options.viewports ?? VIEWPORTS,
		locales: options.locales ?? [],
		freeze,
		sendWrites: shared.sendWrites,
		...(options.source ? { source: options.source } : {}),
		...(options.oldRouting ? { oldRouting: options.oldRouting } : {}),
		...(options.data ? { data: options.data } : {}),
		roles,
		...(options.unchecked ? { unchecked: options.unchecked } : {}),
		accepted: options.accepted ?? [],
		automaticOff: options.automaticOff ?? [],
		...(options.only ? { only: options.only } : {}),
		stages: { ...routeStages(base), load: loadPhase, navigation: Boolean(options.navigation) && !options.enginePass },
		...(options.responsiveness ? { responsiveness: options.responsiveness } : {}),
		coverage: Boolean(options.coverage) && !options.enginePass,
		...(options.partial ? { partial: options.partial } : {}),
		cache: Boolean(oldCache),
		auth: Boolean(auth),
		...(options.layoutSurvey ? { sharedLater: true as const } : {}),
	};
	const observed = options.observations && new GuardedObservations(options.observations, (line) => void process.stderr.write(line));
	await observed?.header(header);
	const event = async (e: RunEvent) => void (await observed?.event(e));
	try {
		let routes: RouteResult[] = [];
		const unreachable = (route: string) => (error: unknown) => loadTimeout(route, error, [options.oldOrigin, options.newOrigin]) ?? stopped(route, error, [options.oldOrigin, options.newOrigin]);
		const endpoints = new Set(options.endpoints ?? []);
		const redirects = new Set(options.redirects ?? []);
		const kinds = await pool(options.routes, 8, async (route) => {
			const http = await captureRouteHttp(base.old, route, tagHeaders(base.old)).catch((error: unknown) => (classify(error) ? ('unreachable' as const) : undefined));
			if (http === 'unreachable') return 'page';
			// A route the old app redirects off its own origin is compared by its status and redirect chain: the page it lands on
			// is another site's. (A same-origin redirect, a login guard or a locale, still checks the page it shows.)
			if (http && http.chain.length > 1 && new URL(http.chain.at(-1)!.url, options.oldOrigin).origin !== new URL(options.oldOrigin).origin) return 'redirect';
			return isPage(http?.contentType ?? '') ? 'page' : 'endpoint';
		});
		options.routes.forEach((route, i) => {
			if (kinds[i] === 'endpoint') endpoints.add(route);
			if (kinds[i] === 'redirect') redirects.add(route);
		});
		const allPages = options.routes.filter((route) => !endpoints.has(route) && !redirects.has(route));
		const groupPages = options.templates !== false && options.templates?.site ? [...new Set([...options.templates.site, ...allPages])] : allPages;
		const groups: TemplateGroup[] = options.templates !== false && groupPages.length > (options.templates?.threshold ?? TEMPLATE_THRESHOLD) ? await groupTemplates(base.old, groupPages, options.templates?.patterns) : [];
		await event({ kind: 'plan', endpoints: [...endpoints], redirects: [...redirects], groups });
		const { groupOf, light } = templateGroups(groups);
		const coverages: RouteCoverage[] = [];
		const wasteReferences: WasteReport[] = [];
		const navigation: NavigationResult[] = [];
		const full = allPages.filter((route) => !light(route));
		const layoutOf = async (env: Run, role: string | undefined): Promise<readonly SurveyRow[]> => {
			if (options.layoutSurvey) return surveyRows(options.layoutSurvey, role, full);
			return full.length > 1 ? surveyLayout(browser, env, full, options) : [];
		};
		const surveys: { role: string | null; routes: readonly SurveyRow[] }[] = [];
		for (const role of roles) {
			let roleRun = base;
			if (auth && role && role !== ANONYMOUS) {
				const signed = await signInAs(browser, base, role, auth.roles[role]!, auth, options.authStateDir);
				logins.push(signed.login);
				await event({ kind: 'login', role, login: signed.login, signedIn: Boolean(signed.run) });
				if (!signed.run) continue;
				roleRun = signed.run;
			}
			// A widget is shared only among one role's routes: a signed-in visitor may meet another one behind the same markup.
			if (roleRun.probes) roleRun = { ...roleRun, probes: { ...roleRun.probes, shared: new Map<string, SharedProbe>() } };
			if (options.writeLayoutSurvey) {
				surveys.push({ role: role ?? null, routes: await surveyLayout(browser, roleRun, full, options) });
				continue;
			}
			if (options.only === 'load') {
				if (!role || role === ANONYMOUS) routes.push(...allPages.map((route) => withTemplate(groupOf, { ...partialResult(route, [], []), ok: true, only: 'load' as const })), ...outOfPart([...endpoints], [...redirects], 'load', role));
				continue;
			}
			if (options.only === 'embeds') {
				const step: EmbedCheckOptions = { ...(options.embeds ?? {}), claimed: new Map<string, string>() };
				const viewports = options.viewports ?? VIEWPORTS;
				for (const route of allPages) {
					const out = await checkEmbeds(browser, { old: roleRun.old, new: roleRun.new }, route, viewports, step).catch((error: Error) => ({ failures: [{ route, dimension: 'rendered' as const, check: 'embed step', expected: 'the embed step runs', actual: error.message.split('\n')[0]!, hint: 'The embed step could not load the route on one side.' }], shots: [], results: [] }));
					await event({ kind: 'embeds only', ...(role ? { role } : {}), route, out: { failures: out.failures, shots: out.shots } });
					routes.push(embedsOnly(groupOf, route, out, role));
				}
				routes.push(...outOfPart([...endpoints], [...redirects], 'embeds', role));
				continue;
			}
			if (options.only === 'probes') {
				const probing = { ...roleRun, probes: roleRun.probes ?? { shared: new Map<string, SharedProbe>() } };
				const viewports = options.viewports ?? VIEWPORTS;
				for (const route of allPages) {
					const log = new RouteLog(observed && ((row) => observed.row(row)));
					const result = await probesOnly(recording(liveProducers(browser, probing, probing, { old: [], new: [] }, route, viewports, loginPaths), log), routeContext(probing, route, role, options, false));
					await observed?.route({ route, ...(role ? { role } : {}), kind: 'probes' }, log.rows);
					routes.push(asRole(withTemplate(groupOf, { ...result, ok: result.failures.length === 0, only: 'probes' as const }), role));
				}
				routes.push(...outOfPart([...endpoints], [...redirects], 'probes', role));
				continue;
			}
			if (options.only === 'feel') {
				const feeling = { ...roleRun, feel: (roleRun as FeelingRun).feel ?? { blocked: blockedHosts(options.block), shared: new Set<string>() } };
				for (const route of allPages) {
					const log = new RouteLog(observed && ((row) => observed.row(row)));
					const result = await feelOnly(recording(liveProducers(browser, feeling, feeling, { old: [], new: [] }, route, options.viewports ?? VIEWPORTS, loginPaths), log), routeContext(feeling, route, role, options, false));
					await observed?.route({ route, ...(role ? { role } : {}), kind: 'feel' }, log.rows);
					const kept = asRole(withTemplate(groupOf, { ...result, ok: result.failures.length === 0, only: 'feel' as const }), role);
					routes.push(artifacts ? await artifacts.keep(kept) : kept);
				}
				routes.push(...outOfPart([...endpoints], [...redirects], 'feel', role));
				continue;
			}
			if (options.only === 'drawing') {
				for (const route of allPages) {
					let seen: { row?: DrawingRow; error?: string } = {};
					const producers = liveProducers(browser, roleRun, roleRun, { old: [], new: [] }, route, options.viewports ?? VIEWPORTS, loginPaths);
					const result = await drawingOnly(async (stage, request) => {
						if (stage !== 'drawing') throw new Error(`check --only drawing asked for the ${stage} stage`);
						const row = await producers.drawing(request as RouteStages['drawing']['request']).catch((error: Error) => {
							seen = { error: error.message.split('\n')[0]! };
							throw error;
						});
						seen = { row };
						return row;
					}, routeContext(roleRun, route, role, options, false));
					await event({ kind: 'drawing only', ...(role ? { role } : {}), route, ...seen });
					routes.push(asRole(withTemplate(groupOf, { ...result, ok: result.failures.length === 0, only: 'drawing' as const }), role));
				}
				routes.push(...outOfPart([...endpoints], [...redirects], 'drawing', role));
				continue;
			}
			const oldLanding = (env: SideEnv) => (route: string) => landing(browser, env, route, (options.viewports ?? VIEWPORTS)[0]!);
			if (options.coverage && !options.enginePass) {
				const coverage = await checkCoverage(roleRun.old, roleRun.new, options.coverage, role, oldLanding(roleRun.old));
				coverages.push(coverage);
				await event({ kind: 'coverage', coverage });
			}
			const data = options.data && role && role !== ANONYMOUS ? { ...options.data, dir: join(options.data.dir, slug(role)) } : options.data;
			const sharedData = data?.mode === 'replay' ? everyRecording(data.dir).then((responses) => ({ set: randomUUID(), responses })) : undefined;
			const pages = allPages;
			const owners = layoutOwners(await layoutOf(roleRun, role));
			roleRun = { ...roleRun, owners: [...owners].sort(), journeys: { ...options.journeys, owner: (signature) => owners.get(signature.split(' > ')[0]!) } };
			const progress = options.progress && artifacts ? new CheckProgress(options.progress.dir, { old: options.oldOrigin, new: options.newOrigin, routes: [...options.routes].sort(), role, freeze, block: options.block ?? null, motion: options.motion ?? null, responsiveness: options.responsiveness ?? null, journeys: options.journeys ?? null, only: options.only ?? null, templates: options.templates ?? null, data: options.data?.mode ?? null }, options.progress.resume) : undefined;
			// The reuse audit's full check of a route: nothing reused, its rows kept nowhere, what the run reports untouched.
			const fullAgain = async (run: Run, route: string) => {
				const full = await withDeadline(route, run, routeTimeout(options), (scoped) => liveRouteCheck(browser, scoped, route, role, loginPaths, { ...options, stageReuse: undefined, continueDir: undefined }, light(route), new RouteLog())).catch(unreachable(route));
				oldCaptures.delete(full);
				forgetFailures(full.failures);
				return full;
			};
			const checked = await pool(pages, options.concurrency ?? DEFAULT_CONCURRENCY, async (route) => {
				const key = { route, ...(role ? { role } : {}), kind: 'page' as const };
				const written = (await progress?.done(route, role)) ?? (!role || role === ANONYMOUS ? options.resumed?.get(route) : undefined);
				// A route an earlier run stopped at its limit with work kept is no result to resume: it is continued.
				const earlier = written?.infrastructure?.cause === CONTINUES && options.continueDir ? undefined : written;
				if (earlier) {
					if (observed) await observed.route(key, [observed.row({ stage: 'resumed', req: '', value: earlier })]);
					await options.onRoute?.(earlier);
					return earlier;
				}
				const { run, failures } = data?.mode === 'replay' ? await replayRoute(roleRun, data.dir, route, sharedData!) : { run: roleRun, failures: [] };
				const newLog = () => new RouteLog(observed && ((row) => observed.row(row)));
				let log = newLog();
				const checkOn = (browser: Browser) => {
					const mine = (log = newLog());
					return withDeadline(route, run, routeTimeout(options), (scoped) => liveRouteCheck(browser, scoped, route, role, loginPaths, options, light(route), mine), mine);
				};
				const done = await (relaunched
					? relaunched.retried(route, checkOn, async () => {}).then((got) => {
							if ('value' in got) return got.value;
							log = newLog();
							log.record({ stage: 'outcome', req: '', value: got.failed });
							return stopped(route, new Error(`${got.failed}, on both tries`), [options.oldOrigin, options.newOrigin]);
						})
					: checkOn(browser)
				).catch(unreachable(route));
				const audit = options.audit && (!role || role === ANONYMOUS) ? options.audit : undefined;
				if (audit?.stages.has(route) && !audit.whole.has(route) && stageTallies.get(done)?.reused.length) {
					// Checked again with nothing reused, its rows kept nowhere: what the run reports stays the reusing check's.
					const full = await fullAgain(run, route);
					const first = auditDiff(route, 'stages', done, full);
					const settled = first ? auditConfirm(first, await fullAgain(run, route)) : {};
					audit.checked(route, settled.confirmed, settled.noise);
				}
				const old = oldCaptures.get(done);
				oldCaptures.delete(done);
				forgetFailures(done.failures);
				if (data?.mode === 'record' && old) {
					const first = Object.values(old.pages)[0];
					const records = first?.network?.records ?? [];
					const live = await recordLive(browser, run.old, route, first?.sockets ?? [], data.liveWindowMs ?? 0, (options.viewports ?? VIEWPORTS)[0]!);
					await writeRecording(data.dir, { route, recordedFrom: options.oldOrigin, at: startedAt, responses: recordable(records), ...(live ? { live } : {}) });
				}
				if (observed) await observed.route(key, [...(failures.length ? [observed.row({ stage: 'data', req: '', value: failures })] : []), ...log.rows]);
				const checkedAs = routeOutcome(groupOf, done, role, failures);
				const kept = artifacts ? await artifacts.keep(checkedAs) : checkedAs;
				await progress?.write(route, role, kept, acceptedRoute(kept, { old: options.oldOrigin, new: options.newOrigin }, startedAt, header.accepted, header.automaticOff));
				await options.onRoute?.(kept);
				return kept;
			});
			const navRun = options.navigation && !partial && !options.enginePass ? await navigationRun(roleRun, data, pages) : undefined;
			const navigated = navRun ? await checkNavigation(browser, navRun.new, pages, { concurrency: options.concurrency ?? DEFAULT_CONCURRENCY, old: navRun.old, ...options.navigation }) : undefined;
			if (navigated) {
				navigation.push(navigated);
				await event({ kind: 'navigation', result: navigated });
			}
			const compared = roleCompared(checked, navigated, Boolean(options.layoutSurvey));
			// A route reused whole is compared once its run-level stages are added, as its kept result had them.
			if (options.audit && (!role || role === ANONYMOUS)) for (const result of compared) {
				const whole = options.audit.whole.get(result.route);
				if (!whole) continue;
				const first = auditDiff(result.route, 'whole', whole, result);
				const settled = first ? auditConfirm(first, await fullAgain(roleRun, result.route)) : {};
				options.audit.checked(result.route, settled.confirmed, settled.noise);
			}
			routes.push(...(artifacts ? await Promise.all(compared.map((r) => artifacts.keep(r))) : compared));
			// An engine's own pass has no behaviour stages to run on an endpoint or a redirect: each is listed as done, with no rows.
			if (options.enginePass) {
				routes.push(...[...endpoints, ...redirects].map((route) => asRole({ ...partialResult(route, [], []), ok: true }, role)));
				continue;
			}
			for (const route of endpoints) {
				const result = await checkEndpoint(roleRun, route).catch(unreachable(route));
				await event({ kind: 'endpoint', ...(role ? { role } : {}), route, result });
				routes.push(asRole(result, role));
			}
			for (const route of redirects) {
				const result = await checkRedirect(roleRun, route, oldLanding(roleRun.old)).catch(unreachable(route));
				await event({ kind: 'redirect', ...(role ? { role } : {}), route, result });
				routes.push(asRole(result, role));
			}
		}
		if (options.writeLayoutSurvey) {
			await options.writeLayoutSurvey({ version: LAYOUT_SURVEY_VERSION, roles: surveys });
			return finishReport(header, [], logins, [], [], groups, allPages, { kind: 'footer', pinned: pinnedCounts(new Map()), wasteReferences: [] });
		}
		if (loadPhase) {
			const routesToLoad = loadable(routes, allPages, light);
			const bypassed = Boolean(options.headers && Object.keys(options.headers).length) || Boolean(options.cookies?.length);
			// The bypass token goes to the two apps' origins alone; PageSpeed Insights, which cannot carry it, is left out.
			const bypass = bypassed ? { origins: [options.oldOrigin, options.newOrigin], ...(options.headers ? { headers: options.headers } : {}), ...(options.cookies?.length ? { cookies: options.cookies } : {}) } : undefined;
			// With --reuse, each measurement is taken back while what both sides serve for its route is as it was (run-stage-reuse.ts).
			const kept = options.runStageReuse;
			const say = (line: string) => void process.stderr.write(line);
			// Routes whose Lighthouse and slow-network measurements were taken back: their times are not this run's.
			const taken = new Set<string>();
			const networkTaken = new Set<string>();
			const lighthouse = { ...(options.block ? { block: options.block } : {}), ...options.load, ...(bypass ? { bypass } : {}) };
			const { psi: _psi, ...measuredWith } = lighthouse;
			const loads = bypassed ? await measureLoad({ old: options.oldOrigin, new: options.newOrigin }, routesToLoad, lighthouse) : await measuredOnce(kept, 'lighthouse', routesToLoad, { origins: [options.oldOrigin, options.newOrigin], measuredWith }, (rs) => measureLoad({ old: options.oldOrigin, new: options.newOrigin }, rs, lighthouse), { log: say, taken });
			for (const [route, load] of loads) if (load.ms !== undefined && !taken.has(route)) profileLine(route, 'Lighthouse', load.ms);
			const psiOptions = options.load?.psi;
			if (psiOptions !== false && !bypassed) {
				const key = psiOptions?.key ?? psiKey();
				const { key: _key, ...psiWith } = psiOptions ?? {};
				const psi = await measuredOnce(kept, 'psi', [...loads.keys()], { origins: [options.oldOrigin, options.newOrigin], psiWith, keyed: Boolean(key) }, async (rs) => new Map(await Promise.all(rs.map(async (route) => [route, await measurePsi({ old: options.oldOrigin, new: options.newOrigin }, route, { ...psiOptions, ...(key ? { key } : {}) })] as const))), { log: say });
				for (const [route, load] of loads) loads.set(route, { ...load, psi: psi.get(route)! });
			}
			const networkOptions = options.load?.network;
			if (networkOptions) {
				// The proxy cannot add a bypass token to https requests it only tunnels.
				const networkWith = { afterAnswerMs: CHECK_AFTER_ANSWER_MS, timeoutMs: CHECK_RUN_TIMEOUT_MS, ...networkOptions };
				const { concurrency: _concurrency, cacheDir: _cacheDir, ...networkKeyed } = networkWith as typeof networkWith & { concurrency?: number; cacheDir?: string };
				const measured = bypassed ? undefined : await measuredOnce(kept, 'network', [...loads.keys()], { origins: [options.oldOrigin, options.newOrigin], networkKeyed }, (rs) => measureRoutesNetwork({ old: options.oldOrigin, new: options.newOrigin }, rs, networkWith), { log: say, taken: networkTaken });
				for (const [route, load] of loads) loads.set(route, { ...load, network: measured?.get(route) ?? { unavailable: 'not measured: --header and --cookie cannot be sent through the throttling proxy' } });
				for (const [route, network] of measured ?? []) if (network.ms && !networkTaken.has(route)) profileLine(route, 'slow network', network.ms);
			}
			const navOptions = options.load?.navTiming;
			if (navOptions) {
				// The site's largest template groups, chosen over every page so each shard of a site times the same ones (those it holds).
				const timed = navTimedRoutes(groups, [...loads.keys()], navOptions.layouts ?? DEFAULT_NAV_LAYOUTS);
				for (const route of loads.keys()) {
					const load = loads.get(route)!;
					if (bypassed) loads.set(route, { ...load, navTiming: { unavailable: 'not measured: --header and --cookie cannot be sent through the throttling proxy' } });
					else if (timed.includes(route)) {
						// Every route the site times shares the check's significance: as many as the largest groups give, at most the cap.
						const share = Math.min(navOptions.layouts ?? DEFAULT_NAV_LAYOUTS, groups.length || loads.size);
						// It moves between pages of the site: every route the run measures counts, as served now.
						const navTiming = (await measuredOnce(kept, 'navTiming', [route], { origins: [options.oldOrigin, options.newOrigin], navOptions, share }, async () => new Map([[route, await measureNavTiming({ old: options.oldOrigin, new: options.newOrigin }, route, { ...navOptions, layouts: share }).catch((error: Error) => ({ unavailable: `not measured: ${error.message.split('\n')[0]}`, failed: true as const }))]]), { extra: () => [...loads.keys()].sort().map((r) => [r, kept?.served.get(r) ?? null]), log: say })).get(route)!;
						loads.set(route, { ...load, navTiming });
						if ('ms' in navTiming) profileLine(route, 'navigation timing', navTiming.ms);
					}
				}
			} else for (const route of navTimedRoutes(groups, [...loads.keys()], DEFAULT_NAV_LAYOUTS)) loads.set(route, { ...loads.get(route)!, navTiming: { unavailable: 'not measured (--no-nav-timing)' } });
			const wasteOptions = options.load?.waste;
			if (wasteOptions) {
				const control = networkOptions?.control ? { control: networkOptions.control } : {};
				const wasted = bypassed ? undefined : await measuredOnce(kept, 'waste', [...loads.keys()], { origin: options.newOrigin, wasteOptions, control }, async (rs) => new Map(await Promise.all(rs.map(async (route) => [route, await measureWaste(new URL(route, options.newOrigin).href, { ...wasteOptions, ...control }).catch((error: Error) => ({ unavailable: error.message.split('\n')[0]! }))] as const))), { log: say });
				for (const [route, load] of loads) {
					const waste = bypassed ? { unavailable: 'not measured: --header and --cookie cannot be sent through the throttling proxy' } : wasted!.get(route)!;
					loads.set(route, { ...load, waste });
				}
				for (const url of wasteOptions.references ?? []) wasteReferences.push(await measureWaste(url, wasteOptions));
			}
			await event({ kind: 'loads', loads: [...loads] });
			routes = applyLoads(routes, loads);
		}
		const footer = { kind: 'footer' as const, pinned: pinnedCounts(base.new.liveCounts ?? new Map()), ...(oldCache ? { cache: { ...oldCache.counts } } : engineCache ? { cache: { ...engineCache.counts } } : {}), wasteReferences };
		await event(footer);
		return finishReport(header, routes, logins, coverages, navigation, groups, allPages, footer);
	} finally {
		await relaunched?.close();
		await webkitBrowser?.close();
		await laneBrowsers?.[0].close();
		if (!webkitBrowser) await laneBrowsers?.[1].close();
		if (touchWebkit !== webkitBrowser) await touchWebkit?.close();
		await Promise.all((engines?.own ?? []).map((b) => b.close()));
	}
}

/** The browsers of the engines the behaviour stages run in: one another stage of the check already started is shared; the rest are started here, and closed by the caller (`own`). */
async function launchEngines(names: readonly Engine[], started: Partial<Record<Engine, Browser>>): Promise<{ browsers: Partial<Record<Engine, Browser>>; own: Browser[] }> {
	const types = { firefox, webkit } as const;
	const own: Browser[] = [];
	const settled = await Promise.allSettled(names.map(async (name) => {
		if (started[name]) return [name, started[name]] as const;
		const launched = await types[name].launch().then(closedOnExit);
		own.push(launched);
		return [name, launched] as const;
	}));
	const failed = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
	if (failed) {
		await Promise.all(own.map((b) => b.close()));
		throw new Error(`the behaviour stages run in ${names.map((n) => ENGINE_NAMES[n]).join(' and ')} too, which did not start (${(failed.reason as Error).message.split('\n')[0]}): install ${names.length > 1 ? 'them' : 'it'} with \`npx playwright install ${names.join(' ')}\`, or leave out --behaviour-engine`);
	}
	return { browsers: Object.fromEntries(settled.map((r) => (r as PromiseFulfilledResult<readonly [Engine, Browser]>).value)), own };
}

export async function writeReport(report: Report, dir: string, status?: Status): Promise<string> {
	await mkdir(dir, { recursive: true });
	const put = (png: Png, file: string) => (Buffer.isBuffer(png) ? writeFile(file, png) : copyFile(png.path, file));
	const diffs: Record<string, string[]> = {};
	for (const route of report.routes) {
		for (const diff of route.visualDiffs) {
			const file = join(dir, 'diffs', `${slug(route.route)}.${diff.viewport}.png`);
			await mkdir(join(dir, 'diffs'), { recursive: true });
			await put(diff.png, file);
			(diffs[route.route] ??= []).push(file);
		}
	}
	for (const route of report.routes) {
		const file = journeysFile(dir, route.route);
		if (!route.journeys?.length && (!route.storedJourneys || resolve(route.storedJourneys.path) === resolve(file))) continue;
		await mkdir(dirname(file), { recursive: true });
		await (route.journeys?.length ? writeFile(file, journeysJson(route.route, report.old, route.journeys)) : copyFile(route.storedJourneys!.path, file));
	}
	const path = join(dir, 'report.json');
	// Written a route at a time: a whole run's report as one string (65 MB of JSON and 80 MB of HTML on a large site) ran the checker out of heap at its very end.
	await streamTo(path, jsonReportParts(report, diffs));
	const shots = resolve(dir, SHOTS_DIR);
	const images = new Map<string, Png>();
	await streamTo(join(dir, 'report.html'), renderHtmlParts(report, (png) => {
		const name = Buffer.isBuffer(png) ? shotName(png) : `${SHOTS_DIR}/${basename(png.path)}`;
		if (Buffer.isBuffer(png) || resolve(dirname(png.path)) !== shots) images.set(name, png);
		return name;
	}, status));
	if (images.size) await mkdir(shots, { recursive: true });
	for (const [name, png] of images) await put(png, join(dir, name));
	return path;
}

/** report.json in pieces, one route at a time. */
export function* jsonReportParts(report: Report, diffs: Readonly<Record<string, string[]>> = {}): Generator<string> {
	const { routes, ...top } = jsonReport(report, diffs);
	const head = JSON.stringify(top, null, '\t');
	yield `${head.slice(0, -2)},\n\t"routes": [`;
	for (const [i, r] of routes.entries()) yield `${i ? ',' : ''}\n\t\t${JSON.stringify(r)}`;
	yield '\n\t]\n}\n';
}

/** Writes the pieces to a stream one after another, waiting for each to drain, so no more than a piece is held. */
export async function writePieces(out: NodeJS.WritableStream, pieces: Iterable<string>): Promise<void> {
	for (const piece of pieces) if (!out.write(piece)) await new Promise<void>((drained) => out.once('drain', () => drained()));
}

async function streamTo(file: string, pieces: Iterable<string>): Promise<void> {
	const out = createWriteStream(file);
	const done = new Promise<void>((resolveDone, reject) => {
		out.on('finish', resolveDone);
		out.on('error', reject);
	});
	await writePieces(out, pieces);
	out.end();
	await done;
}
