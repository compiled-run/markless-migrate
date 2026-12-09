// `markless-migrate replay`: the journeys a check stored for a route (`.migrate/journeys/<route>.json`), those whose name holds a
// given text, replayed and judged as the behaviour stage judges them, so one red row can be looked at again without a full check.
import { readFile } from 'node:fs/promises';
import type { Browser } from 'playwright';
import { journeysFile } from './artifacts.ts';
import { defaultEnv } from './browser.ts';
import { compareJourneys } from './journeys-compare.ts';
import { replayAll, type Journey } from './journeys.ts';
import { blocker } from './trackers.ts';
import { VIEWPORTS, type Failure } from './types.ts';

export interface ReplayOptions {
	readonly old: string;
	readonly new: string;
	readonly route: string;
	/** Text a journey's name holds (as the report names its rows without the step). */
	readonly journey: string;
	/** The check's state folder, where it stored the route's journeys. */
	readonly dir: string;
	readonly block?: readonly string[];
}

export interface Replayed {
	readonly journeys: readonly string[];
	readonly failures: readonly Failure[];
}

/** The route's stored journeys whose name holds `text`, as the check explored them (without what the old page answered then). */
export async function storedJourneys(dir: string, route: string, text: string): Promise<Journey[]> {
	const file = journeysFile(dir, route);
	const stored = JSON.parse(await readFile(file, 'utf8').catch(() => {
		throw new Error(`no stored journeys for ${route} in ${file}: run check on it first`);
	})) as { journeys: (Journey & { expected?: unknown })[] };
	return stored.journeys.filter((j) => j.name.includes(text)).map(({ expected: _, ...journey }) => journey);
}

/** Replays them as the behaviour stage does: on the old page twice (what varies between those runs is noise), on the new page once, judged alike. */
export async function replayJourneys(browser: Browser, options: ReplayOptions): Promise<Replayed> {
	const journeys = await storedJourneys(options.dir, options.route, options.journey);
	if (!journeys.length) return { journeys: [], failures: [] };
	const block = blocker({ add: [...(options.block ?? [])] });
	const viewport = VIEWPORTS.find((v) => !v.isMobile)!;
	const side = (origin: string) => replayAll(browser, defaultEnv(origin, { block }), options.route, viewport, journeys);
	const first = await side(options.old);
	const second = await side(options.old);
	const next = await side(options.new);
	return { journeys: journeys.map((j) => j.name), failures: compareJourneys(options.route, [first, second], journeys, next) };
}
