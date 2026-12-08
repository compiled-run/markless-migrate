// The `original produce` stage: one shard of the original's dataset, the routes of the buckets it owns, observed on the frozen
// old site alone and written as rows. Shared layout controls are dealt by the site's one layout survey, as a check deals them.
import { availableParallelism, hostname } from 'node:os';
import { chromium, webkit, type Browser } from 'playwright';
import { Relauncher } from '../../convert/relaunch.ts';
import { defaultEnv, LAUNCH } from '../../check/browser.ts';
import { layoutOwners, type SurveyRow } from '../../check/layout-survey.ts';
import { blocker } from '../../check/trackers.ts';
import { isSwitched } from '../../switch/state.ts';
import { bucketOf, BUCKETS, keys, type Conditions } from './dataset.ts';
import { drift, readLock } from './lock.ts';
import { observeOriginal, writeObserved, type RouteRow } from './produce.ts';
import { DatasetWriter, type Part } from './store.ts';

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
	 * False: control parity's pop-up places are not recorded in WebKit, and a check that compares them there observes those
	 * old uses live. `original produce` always records them; a caller with Chromium alone (a unit test) leaves WebKit out.
	 */
	readonly webkit?: boolean;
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
	const moved = await drift(lock);
	if (moved.length) throw new Error(`datasets.lock is behind the producers' code for ${moved.map((d) => d.table).join(', ')}: run \`node scripts/datasets-lint.ts --update\` (and bump a version if its rows are meant to change) before producing`);
	const problem = options.shard && shardProblem(options.shard);
	if (problem) throw new Error(problem);
	const log = options.log ?? (() => {});
	const c = options.conditions;
	const env = defaultEnv(options.oldOrigin, { freeze: c.freeze, block: blocker(c.block), sendWrites: c.sendWrites, ...(c.serverClock ? { serverClock: true } : {}), ...(c.routing ? { routing: c.routing } : {}) });
	const owners = layoutOwners(options.survey);
	const writer = new DatasetWriter(options.out, { site: options.site, originalId: options.originalId, conditions: c, versions: lock.producers, routes: options.routes, runner: process.env.RUNNER_NAME ?? hostname(), shard: options.shard ? `${options.shard.index}-of-${options.shard.count}` : '0' });
	// The site-wide survey is written once, by the first shard.
	if (!options.shard?.index) for (const row of options.survey) await writer.add('layout_survey', keys.route(row.route), undefined, row);
	const relaunched = await new Relauncher<Browser>(() => chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] }), log).start();
	// WebKit, for control parity's pop-up places there: every check that compares them reads them from the dataset.
	let webkitBrowser: Browser | undefined;
	const webkitOf = async (): Promise<Browser> => {
		if (webkitBrowser?.isConnected()) return webkitBrowser;
		webkitBrowser = await webkit.launch().catch((error: Error) => {
			throw new Error(`control parity's pop-up places are recorded in WebKit, which did not start (${error.message.split('\n')[0]}): install it with \`npx playwright install webkit\``);
		});
		return webkitBrowser;
	};
	const mine = shardRoutes(options.routes, options.shard);
	let next = 0;
	const one = async (route: string) => {
		const started = Date.now();
		const explore = { ...c.journeys, owner: (signature: string) => owners.get(signature.split(' > ')[0]!), serves: (path: string) => isSwitched([route, ...c.switched], path) };
		const got = await relaunched.retried(route, async (browser) => observeOriginal(browser, env, route, { viewports: c.viewports, explore, ...(options.webkit === false ? {} : { webkit: await webkitOf() }) }), async () => {}).catch((error: Error) => ({ failed: failure(error) }));
		let row: RouteRow | FailedRoute;
		if ('value' in got) row = await writeObserved(writer, route, got.value);
		else {
			row = { failed: got.failed };
			await writer.add('routes', keys.route(route), route, row);
		}
		log(`${route} ${'failed' in row ? `not observed: ${row.failed}` : `${row.kind}${row.live ? ` (live: ${Object.keys(row.live).join(', ')})` : ''}`} in ${((Date.now() - started) / 1000).toFixed(0)} s`);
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
