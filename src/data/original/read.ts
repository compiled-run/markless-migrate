// The original's rows put back into the shapes a check's old half has, so the judges read a stored original as a live one.
import { PNG } from 'pngjs';
import type { StoredAnswer } from '../../check/browser.ts';
import type { OldHalf, ParityOriginal, ParitySettings } from '../../check/control-parity.ts';
import type { Motion, Use } from '../../check/control-parity-compare.ts';
import type { ElementCoverage, Exploration, Journey, RecordedJourney, Run } from '../../check/journeys.ts';
import type { ForcedStatesRow } from '../../check/states-compare.ts';
import type { MenusOld, StoredMenus } from '../../check/menus.ts';
import type { OldShortcuts } from '../../check/shortcuts.ts';
import type { OldTaps, StoredTaps } from '../../check/touch.ts';
import type { StyleSource } from '../../check/stylesheet.ts';
import type { RouteCapture, Viewport } from '../../check/types.ts';
import { digest } from '../codec.ts';
import { keys, menusKey, parityKey, probesKey, SAMPLES, shortcutsKey, statesKey, touchKey, type ReplayMode, type Table } from './dataset.ts';
import type { ParityStored, RouteRow } from './produce.ts';
import { readLock, type Lock } from './lock-file.ts';
import { Dataset, DatasetError, MissingRow } from './store.ts';
import { sequenceId, type OldScan, type OldSequence, type StoredProbes } from '../../check/probes.ts';

export interface OriginalLoads {
	readonly olds: readonly RouteCapture[];
	readonly loads: readonly string[];
	readonly answers: readonly StoredAnswer[];
}

export interface OriginalJourneys {
	readonly explored: Exploration;
	readonly runs: readonly Run[];
	readonly oldRisky: Run;
	readonly oldRiskyAgain: Run;
	readonly dark?: readonly Run[];
	readonly arrival?: { readonly journeys: readonly Journey[]; readonly runs: readonly Run[] };
}

export function originalRoute(dataset: Dataset, route: string): RouteRow {
	const row = dataset.row<RouteRow | { readonly failed: string }>('routes', route, keys.route(route));
	if ('failed' in row) throw new DatasetError(`the original could not be observed on ${route} when its dataset was produced (${row.failed})`);
	return row;
}

/** The route's three loads; a light page's at its first viewport alone, as the check loads it. */
export function originalLoads(dataset: Dataset, route: string, viewports: readonly Viewport[]): OriginalLoads {
	const all = dataset.manifest.conditions.viewports.map((v) => v.name);
	const names = viewports.map((v) => v.name);
	if (names.some((n) => !all.includes(n))) throw new DatasetError(`the dataset was loaded at ${all.join(', ')}, not ${names.join(', ')}`);
	const olds = Array.from({ length: SAMPLES.loads }, (_, i) => {
		const sample = dataset.row<RouteCapture>('loads', route, keys.load(route, all, i));
		return names.length === all.length ? sample : { ...sample, pages: Object.fromEntries(names.map((n) => [n, sample.pages[n]!])) };
	});
	const { loads } = dataset.row<{ loads: string[] }>('loads', route, keys.load(route, all, -1));
	const answers = dataset.rows<StoredAnswer>('responses', route).map((r) => r.value);
	return { olds, loads, answers };
}

/** Every third-party answer the original's pages read, for the run to give both sides before any route is checked. */
export function originalAnswers(dataset: Dataset, routes: readonly string[]): StoredAnswer[] {
	const byUrl = new Map<string, StoredAnswer>();
	for (const route of routes) for (const r of dataset.holds('responses', route) ? dataset.rows<StoredAnswer>('responses', route) : []) if (!byUrl.has(r.value.url)) byUrl.set(r.value.url, r.value);
	return [...byUrl.values()];
}

type ExplorationRow = Omit<Exploration, 'journeys' | 'elements'> & { readonly journeys: number; readonly elements: number; readonly arrivalJourneys: readonly Journey[] };

/** The route's exploration and every replay of it. */
export function originalJourneys(dataset: Dataset, route: string): OriginalJourneys {
	const { journeys: count, elements: elementCount, arrivalJourneys, ...rest } = dataset.row<ExplorationRow>('journeys', route, keys.exploration(route));
	const replays = new Map(dataset.rows<Run[number]>('replays', route).map((r) => [r.key, r.value]));
	const runsOf = (mode: ReplayMode, journeys: number, samples: number): Run[] =>
		journeys
			? Array.from({ length: samples }, (_, sample) =>
					Array.from({ length: journeys }, (_, j) => {
						const steps = replays.get(keys.replay(route, mode, j, sample));
						if (!steps) throw new DatasetError(`the original's dataset has no ${mode} replay ${sample} of journey ${j} on ${route}`);
						return steps;
					}),
				)
			: [];
	const plain = runsOf('plain', count, SAMPLES.plain);
	const journeys: RecordedJourney[] = Array.from({ length: count }, (_, i) => ({ ...dataset.row<Omit<RecordedJourney, 'expected'>>('journeys', route, keys.journey(route, i)), expected: plain[0]![i]! }));
	const controls = dataset.rows<ElementCoverage>('controls', route);
	if (controls.length !== elementCount) throw new DatasetError(`the original's dataset holds ${controls.length} controls of ${route}, its exploration ${elementCount}`);
	const explored: Exploration = { ...rest, journeys, elements: controls.map((c) => c.value) };
	const risky = runsOf('risky', explored.deferred.length, SAMPLES.risky);
	const darkCount = new Set(dataset.rows('replays', route).filter((r) => r.key.startsWith(`${route}\u0000dark\u0000`)).map((r) => r.key.split('\u0000')[2])).size;
	const dark = runsOf('dark', darkCount, SAMPLES.dark);
	const arrival = runsOf('arrival', arrivalJourneys.length, SAMPLES.arrival);
	return {
		explored,
		runs: plain,
		oldRisky: risky[0] ?? [],
		oldRiskyAgain: risky[1] ?? [],
		...(dark.length ? { dark } : {}),
		...(arrival.length ? { arrival: { journeys: arrivalJourneys, runs: arrival } } : {}),
	};
}

/** The route's forced states on `viewport`, found in the same stylesheets as the check's old loads hold. */
export function originalStates(dataset: Dataset, route: string, viewport: string, sources: readonly StyleSource[]): ForcedStatesRow {
	const row = dataset.row<ForcedStatesRow>('forced_states', route, statesKey(route, viewport));
	if (row.sources !== digest(sources)) throw new DatasetError(`the original's forced states of ${route} were found in other stylesheets than its stored loads hold`);
	return row;
}

/**
 * The old half of the route's probes on `viewport`, asked what this check asks of them (probes.ts probesAsked). None when the
 * dataset does not hold the route's probes (a recording made before them, or of another version), holds none asked that, or
 * the old site could not be probed then: the check probes it live.
 */
export function originalProbes(dataset: Dataset, route: string, viewport: string, asked: unknown): StoredProbes | undefined {
	if (!dataset.holds('probes', route)) return undefined;
	const rows = new Map(dataset.rows<OldScan | OldSequence | { readonly failed: string }>('probes', route).map((r) => [r.key, r.value]));
	const scan = rows.get(probesKey(route, viewport, asked));
	if (!scan || 'failed' in scan || !('found' in scan)) return undefined;
	return {
		scan,
		sequence: (control, sequence) => {
			const key = probesKey(route, viewport, asked, sequenceId(control, sequence));
			const runs = rows.get(key);
			if (!runs || !('old' in runs)) throw new MissingRow(dataset.manifest.originalId, 'probes', route, key);
			return runs;
		},
	};
}

/** OLD's first taps of each control a phone tapped on the route; a control or phone the dataset lacks is tapped live, and every one where the route's table is not held. */
export function originalTouch(dataset: Dataset, route: string): StoredTaps | undefined {
	if (!dataset.holds('touch', route)) return undefined;
	const rows = new Map(dataset.rows<OldTaps>('touch', route).map((r) => [r.key, r.value]));
	return (profile, targets) => rows.get(touchKey(route, profile, targets));
}

/** OLD's half of the route's menus at each viewport; a viewport the dataset lacks is observed live, and every one where the route's table is not held. */
export function originalMenus(dataset: Dataset, route: string): StoredMenus | undefined {
	if (!dataset.holds('menus', route)) return undefined;
	const rows = new Map(dataset.rows<MenusOld>('menus', route).map((r) => [r.key, r.value]));
	return (viewport) => rows.get(menusKey(route, viewport));
}

/** The old half of the route's shortcuts on `viewport`; none when the dataset was produced without them (they are observed live). */
export function originalShortcuts(dataset: Dataset, route: string, viewport: string): OldShortcuts | undefined {
	return dataset.holds('shortcuts', route) ? dataset.row<OldShortcuts>('shortcuts', route, shortcutsKey(route, viewport)) : undefined;
}

// Settings as compared: the same fields and values, whichever order a producer or a check wrote their keys in.
const canonical = (value: unknown): string => JSON.stringify(value, (_key, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v));

const unpackMotion = (m: Motion) => ({ ...m, frames: (m.frames as unknown as Buffer[]).map((f) => PNG.sync.read(f)) });
const unpackUse = (u: Use): Use => ({ ...u, ...(u.motion ? { motion: unpackMotion(u.motion) } : {}), ...(u.close?.motion ? { close: { ...u.close, motion: unpackMotion(u.close.motion) } } : {}) });

/**
 * The original's half of control parity on a route, for a check whose stage runs with `settings` on old pages holding
 * `skipTimers`. None, so the stage is observed live as without a dataset, where the dataset does not hold the table for the
 * route (a recording made before it, or of another version), could not observe the stage on the route, or observed it under
 * other settings or loops. A use of an engine the producer did not run (WebKit, when it was produced without it) is observed
 * live; any other use the row lacks is an error.
 */
export function originalParity(dataset: Dataset, route: string, settings: ParitySettings, skipTimers: readonly string[]): OldHalf | undefined {
	if (!dataset.holds('control_parity', route)) return undefined;
	const row = dataset.row<ParityStored>('control_parity', route, parityKey(route, settings.viewport.name));
	if ('failed' in row || canonical(row.settings) !== canonical(settings) || canonical(row.skipTimers) !== canonical([...skipTimers].sort())) return undefined;
	return recordedHalf(route, row);
}

function recordedHalf(route: string, row: ParityOriginal): OldHalf {
	return {
		read: async (width, sample) => {
			const read = row.reads.find((r) => r.width === width);
			if (!read) throw new DatasetError(`the original's control parity on ${route} holds no read at ${width} px`);
			return sample ? read.b : read.a;
		},
		use: async (key, engine, observe) => {
			if (!row.engines.includes(engine)) return observe();
			const use = row.uses[key];
			if (!use) throw new DatasetError(`the original's control parity on ${route} holds no use ${JSON.stringify(key.split('\u0000').join(' | '))}`);
			return unpackUse(use);
		},
	};
}

/** The tables a check reads of the original besides the probes, control parity, touch, menus and shortcuts; a route's table the dataset does not hold is observed live. */
export const CHECK_READS = ['routes', 'responses', 'loads', 'controls', 'journeys', 'replays', 'forced_states'] as const;

/** Every table a check reads of the original: CHECK_READS and the ones it reads only where the dataset holds them. */
export const CHECK_READS_ANY: readonly Table[] = [...CHECK_READS, 'probes', 'control_parity', 'touch', 'menus', 'shortcuts'];

/**
 * The tables a check reads of a route that the dataset does not hold for it at datasets.lock's versions (each observed live), and
 * `owners` when its journeys were explored under other layout owners than the check's: what a later production records.
 */
export function datasetGaps(dataset: Dataset, route: string, owners: string): string[] {
	const gaps: string[] = CHECK_READS_ANY.filter((t) => !dataset.holds(t, route));
	const recorded = dataset.holds('journeys', route) ? dataset.owners(route) : undefined;
	if (recorded !== undefined && recorded !== owners) gaps.push('owners');
	return gaps;
}

/**
 * Opens the dataset a check names at `lock`'s versions (datasets.lock when none is given): a table it holds of another version is
 * never read, and observed live.
 */
export async function openOriginal(dir: string, lock?: Lock): Promise<Dataset> {
	return Dataset.open(dir, { versions: (lock ?? (await readLock())).producers, tables: [] });
}
