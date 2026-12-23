// /websites/:websiteId/journeys: the commonest ways through the site, page by page and event by event.
import { GET as journeysRoute } from '@/app/api/websites/[websiteId]/journeys/route';
import type { Path } from '../../lib/journey.ts';
import { sectionOf, type Section } from '../section.ts';
import { loadControls, loadHeader } from './overview.ts';

export type JourneyAsked = {
	readonly steps?: string;
	readonly startStep?: string;
	readonly endStep?: string;
	readonly view?: string;
};
export type JourneyPart = { readonly of: string; readonly steps: number; readonly paths: readonly Path[] };
const EVENT_TYPES: Readonly<Record<string, number>> = { views: 1, events: 2 };

export async function journeyPaths(
	section: Section,
	{ steps = '3', startStep = '', endStep = '', view = 'all' }: JourneyAsked,
): Promise<JourneyPart> {
	const paths = await section.get<Path[]>(journeysRoute, {
		...section.asked,
		steps,
		startStep: startStep || undefined,
		endStep: endStep || undefined,
		eventType: EVENT_TYPES[view],
	});
	return {
		of: [steps, startStep, endStep, view].join('\n'),
		steps: Number(steps),
		paths: paths.map(({ items, count }) => ({ items, count: Number(count) })),
	};
}

export async function loadJourneys(
	websiteId: string,
	home: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const section = sectionOf(websiteId, `${home}/journeys`, search, shareToken);
	const [header, controls, part] = await Promise.all([
		loadHeader(websiteId, home, shareToken),
		loadControls(websiteId, section.query, section.dates, { canFilter, shareToken }),
		journeyPaths(section, {}),
	]);
	return { header, controls, part };
}
export type JourneysView = Awaited<ReturnType<typeof loadJourneys>>;
