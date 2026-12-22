// The `original produce` stage: one shard of the original's dataset, the routes of the buckets it owns, observed on the frozen
// old site alone and written as rows. Shared layout controls are dealt by the site's one layout survey, as a check deals them.
import { availableParallelism, hostname } from 'node:os';
import { chromium, webkit, type Browser } from 'playwright';
import { Relauncher } from '../../convert/relaunch.ts';
import { defaultEnv, LAUNCH } from '../../check/browser.ts';
import { layoutOwners, type SurveyRow } from '../../check/layout-survey.ts';
import { blocker, picturesOf } from '../../check/trackers.ts';
import { isSwitched } from '../../switch/state.ts';
import { bucketOf, BUCKETS, conditionsId, groupOf, INPUTS, keys, ownersDigest, producedWith, SITE_TABLES, TABLES, type Conditions, type Table } from './dataset.ts';
import { drift, readLock } from './lock.ts';
import { observeOriginal, writeObserved, type JourneysOriginal, type RouteRow, type UpstreamRoute } from './produce.ts';
import { originalJourneys, originalLoads, type OriginalJourneys } from './read.ts';
import { DatasetWriter, type Dataset, type Part, type ProducerVersions } from './store.ts';

export interface ProduceOptions {
	readonly oldOrigin: string;
	readonly site: string;
	readonly originalId: string;
	/** Every page of the site, in site order. */
	readonly routes: readonly string[];
	readonly conditions: Conditions;
	/** The site's layout survey (check --write-layout-survey), its anonymous rows. */
	readonly survey: readonly SurveyRow[];
	readonly out: string;
	/** This shard's routes (shardRoutes). */
	readonly shard?: { readonly index: number; readonly count: number };
	readonly concurrency?: number;
	readonly log?: (line: string) => void;
	/**
	 * The recording so far, opened at this producer's versions: only what it lacks of each route is produced (staleTables), each
	 * produced group reading the inputs it does not produce from it. Without it, every table of every route is produced.
	 */
	readonly from?: Dataset;
	/** The producer versions written; datasets.lock's when left out. */
	readonly versions?: ProducerVersions;
	/**
	 * False: control parity's pop-up places are not recorded in WebKit, nor the iPhone's taps, and a check observes those old
	 * uses and taps live. `original produce` always records them; a caller with Chromium alone (a unit test) leaves WebKit out.
	 */
	readonly webkit?: boolean;
}

/**
 * What a table production produces of a route: every table the recording does not hold for it at this producer's versions
 * beside the inputs it was produced from, the journeys again when they were explored under other layout owners than this
 * production's survey deals, and everything produced from any of those (producedWith). Nothing for a route the recording holds whole.
 */
export function staleTables(from: Dataset, route: string, owners: string): Set<Table> {
	const routeTables = TABLES.filter((t) => !SITE_TABLES.has(t));
	if (!from.has(route)) return new Set(routeTables);
	const missing = routeTables.filter((t) => !from.holds(t, route));
	const recorded = from.holds('journeys', route) ? from.owners(route) : undefined;
	if (recorded !== undefined && recorded !== owners) missing.push(...groupOf('journeys'));
	return producedWith(missing);
}

/** A recorded route's replays in the shape a producer observes them. */
const replaysOf = (j: OriginalJourneys): JourneysOriginal['replays'] => ({ plain: j.runs, risky: [j.oldRisky, j.oldRiskyAgain].filter((r) => r.length), dark: j.dark ?? [], arrival: j.arrival?.runs ?? [] });

/** The recording's rows of a route that a production of `tables` reads: only the inputs those tables' producers declare. */
export function upstreamOf(from: Dataset, route: string, tables: ReadonlySet<Table>, conditions: Conditions): UpstreamRoute {
	const declared = (input: Table) => {
		if (![...tables].some((t) => INPUTS[t].includes(input) && !tables.has(input))) throw new Error(`${route}: ${input} is no declared input of ${[...tables].join(', ')} read from the recording`);
	};
	return {
		loads: () => {
			declared('loads');
			const { olds, loads } = originalLoads(from, route, conditions.viewports);
			return { samples: olds, loads, answers: [] };
		},
		replays: (): JourneysOriginal['replays'] => {
			declared('replays');
			return replaysOf(originalJourneys(from, route));
		},
		journeys: () => {
			declared('journeys');
			declared('controls');
			const j = originalJourneys(from, route);
			return { explored: j.explored, replays: replaysOf(j) };
		},
		digest: (table) => (from.holds(table, route) ? from.rowsDigest(table, route) : undefined),
	};
}

/**
 * A shard's routes. With at most BUCKETS shards, shard i owns the buckets whose number modulo the count is i. Past that the
 * count is a multiple of BUCKETS, and shard i owns a slice of one bucket, i modulo BUCKETS: every (count / BUCKETS)th of its
 * routes in site order, from the (i / BUCKETS)th. So a bucket too slow for one runner is produced on several, each slice in a
 * folder of its own, and `mergeParts` puts the slices' rows together before the commit.
 */
export const shardRoutes = (routes: readonly string[], shard: ProduceOptions['shard']): string[] => {
	if (!shard) return [...routes];
	if (shard.count <= BUCKETS) return routes.filter((r) => bucketOf(r) % shard.count === shard.index);
	const slices = shard.count / BUCKETS;
	const slice = Math.floor(shard.index / BUCKETS);
	return routes.filter((r) => bucketOf(r) === shard.index % BUCKETS).filter((_, i) => i % slices === slice);
};

/** Why a shard cannot be produced, or undefined when it can. */
export const shardProblem = (shard: { readonly index: number; readonly count: number }): string | undefined =>
	!Number.isInteger(shard.count) || !Number.isInteger(shard.index) || shard.count < 1 || shard.index < 0 || shard.index >= shard.count
		? 'a shard is 0 to count-1'
		: shard.count > BUCKETS && shard.count % BUCKETS
			? `past ${BUCKETS} shards the count is a multiple of ${BUCKETS}, each shard a slice of one bucket`
			: undefined;

/** A route the original could not be observed on is a row too: a check reports it not checked, never observes it live instead. */
export interface FailedRoute {
	readonly failed: string;
}

/** Why a route could not be observed: the error's first line and where in the checker it was thrown. */
function failure(error: Error): string {
	const at = error.stack?.split('\n').find((line) => /\/src\//.test(line))?.trim().replace(/^at /, '');
	return `${error.message.split('\n')[0]!}${at ? ` (at ${at.replace(/^.*\/src\//, 'src/').replace(/\)$/, '')})` : ''}`;
}

export async function produceOriginal(options: ProduceOptions): Promise<Part> {
	const lock = await readLock();
	const moved = options.versions ? [] : await drift(lock);
	if (moved.length) throw new Error(`datasets.lock is behind the producers' code for ${moved.map((d) => d.table).join(', ')}: run \`node scripts/datasets-lint.ts --update\` (and bump a version if its rows are meant to change) before producing`);
	if (options.from && options.from.manifest.conditionsId !== conditionsId(options.conditions)) throw new Error(`the recording was produced under other conditions (${options.from.manifest.conditionsId.slice(0, 12)}) than this production's (${conditionsId(options.conditions).slice(0, 12)}): its rows are no inputs of this production's`);
	const problem = options.shard && shardProblem(options.shard);
	if (problem) throw new Error(problem);
	const log = options.log ?? (() => {});
	const c = options.conditions;
	const pictures = picturesOf(c.block);
	const env = defaultEnv(options.oldOrigin, { freeze: c.freeze, block: blocker(c.block), ...(pictures ? { pictures } : {}), sendWrites: c.sendWrites, ...(c.serverClock ? { serverClock: true } : {}), ...(c.routing ? { routing: c.routing } : {}) });
	const owners = layoutOwners(options.survey);
	const ownersAt = ownersDigest(owners);
	const versions = options.versions ?? lock.producers;
	const writer = new DatasetWriter(options.out, { site: options.site, originalId: options.originalId, conditions: c, versions, routes: options.routes, runner: process.env.RUNNER_NAME ?? hostname(), shard: options.shard ? `${options.shard.index}-of-${options.shard.count}` : '0' });
	// The site-wide survey is written once, by the first shard, unless the recording holds it at this version.
	if (!options.shard?.index && !options.from?.holds('layout_survey')) for (const row of options.survey) await writer.add('layout_survey', keys.route(row.route), undefined, row);
	const relaunched = await new Relauncher<Browser>(() => chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] }), log).start();
	// WebKit, for control parity's pop-up places there and the iPhone's taps: every check that compares them reads them from the dataset.
	let webkitBrowser: Browser | undefined;
	const webkitOf = async (): Promise<Browser> => {
		if (webkitBrowser?.isConnected()) return webkitBrowser;
		webkitBrowser = await webkit.launch().catch((error: Error) => {
			throw new Error(`control parity's pop-up places and the iPhone's taps are recorded in WebKit, which did not start (${error.message.split('\n')[0]}): install it with \`npx playwright install webkit\``);
		});
		return webkitBrowser;
	};
	const mine = shardRoutes(options.routes, options.shard);
	let next = 0;
	const one = async (route: string) => {
		const started = Date.now();
		const tables = options.from ? staleTables(options.from, route, ownersAt) : undefined;
		if (tables && !tables.size) return log(`${route} held whole by the recording`);
		const upstream = tables && options.from ? upstreamOf(options.from, route, tables, c) : undefined;
		const explore = { ...c.journeys, owner: (signature: string) => owners.get(signature.split(' > ')[0]!), serves: (path: string) => isSwitched([route, ...c.switched], path) };
		const got = await relaunched.retried(route, async (browser) => observeOriginal(browser, env, route, { viewports: c.viewports, explore, ...(tables ? { tables } : {}), ...(upstream ? { upstream } : {}), ...(options.webkit !== false && (!tables || tables.has('control_parity') || tables.has('touch')) ? { webkit: await webkitOf() } : {}) }), async () => {}).catch((error: Error) => ({ failed: failure(error) }));
		let row: RouteRow | FailedRoute | undefined;
		if ('value' in got) row = await writeObserved(writer, route, got.value, { owners: ownersAt, ...(tables ? { tables } : {}), ...(upstream ? { upstream } : {}) });
		else {
			// Not observed: the route's routes row says so, and a check observes the whole route live.
			row = { failed: got.failed };
			await writer.add('routes', keys.route(route), route, row);
			writer.finish(route, ['routes'], upstream ? { upstream: (t) => upstream.digest(t) } : {});
		}
		const what = tables ? ` (${[...tables].join(', ')})` : '';
		log(`${route}${what} ${!row ? 'produced' : 'failed' in row ? `not observed: ${row.failed}` : `${row.kind}${row.live ? ` (live: ${Object.keys(row.live).join(', ')})` : ''}`} in ${((Date.now() - started) / 1000).toFixed(0)} s`);
	};
	try {
		if (options.webkit !== false) await webkitOf();
		await Promise.all(
			Array.from({ length: Math.max(1, Math.min(options.concurrency ?? Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2))), mine.length)) }, async () => {
				while (next < mine.length) await one(mine[next++]!);
			}),
		);
		return await writer.close();
	} finally {
		await relaunched.close();
		await webkitBrowser?.close();
	}
}
