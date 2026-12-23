// The parts a page asks for by itself once it is open: another tab, one property, one visitor. Each is what the page
// itself would have been given, for the same visitor (or the holder of the same share link), range and filters.
import { attributionPart } from './pages/attribution.ts';
import { tilePart } from './pages/boards.ts';
import { breakdownPart } from './pages/breakdown.ts';
import { conversionChart, conversionMore, conversionRows } from './pages/conversions.ts';
import { activityGrid, eventData, eventsPart } from './pages/events.ts';
import { heatmapOf, heatPages } from './pages/heatmaps.ts';
import { loadProperty, propertyRows, type Wanted } from './pages/properties.ts';
import { loadSession, sessionData, sessionsPart } from './pages/sessions.ts';
import { journeyPaths } from './pages/journeys.ts';
import { performanceChart, performanceRows } from './pages/performance.ts';
import { loadReplay, replaysPart } from './pages/replays.ts';
import { revenueRows } from './pages/revenue.ts';
import type { Section } from './section.ts';

type Asked = Record<string, string>;
const wanted = ({ source, event = '', name = '', type, filters = '' }: Asked): Wanted => ({
	source: source === 'session' ? 'session' : 'event',
	event,
	name,
	type: Number(type),
	filters,
});

export const PARTS = {
	events: (section: Section, { tab = '' }: Asked) => eventsPart(section, tab),
	activity: (section: Section, { kind = 'all' }: Asked) => activityGrid(section, kind),
	'event-data': (section: Section, { id = '' }: Asked) => eventData(section, id),
	property: (section: Section, asked: Asked) => loadProperty(section, wanted(asked)),
	'property-rows': (section: Section, asked: Asked) => propertyRows(section, wanted(asked)),
	sessions: (section: Section, { tab = '' }: Asked) => sessionsPart(section, tab),
	session: (section: Section, { id = '' }: Asked) => loadSession(section, id),
	breakdown: (section: Section, { fields = '' }: Asked) => breakdownPart(section, fields),
	conversion: (section: Section, asked: Asked) => conversionMore(section, asked),
	'conversion-rows': (section: Section, asked: Asked) => conversionRows(section, asked),
	'conversion-chart': (section: Section, asked: Asked) => conversionChart(section, asked),
	journey: (section: Section, asked: Asked) => journeyPaths(section, asked),
	'performance-chart': (section: Section, { metric = '' }: Asked) => performanceChart(section, metric),
	'performance-rows': (section: Section, { metric = '', type = '' }: Asked) => performanceRows(section, metric, type),
	'heat-pages': (section: Section, { mode = 'click' }: Asked) => heatPages(section, mode),
	heatmap: (section: Section, { mode = 'click', urlPath = '' }: Asked) => heatmapOf(section, mode, urlPath),
	replays: (section: Section, { tab = '' }: Asked) => replaysPart(section, tab),
	replay: (section: Section, { id = '' }: Asked) => loadReplay(section, id),
	'revenue-rows': (section: Section, { type = '' }: Asked) => revenueRows(section, type),
	tile: (section: Section, asked: Asked) => tilePart(section, asked),
	attribution: (section: Section, asked: Asked) => attributionPart(section, asked),
	'session-data': (section: Section, { id = '' }: Asked) => sessionData(section, id),
};
export type Parts = { readonly [Name in keyof typeof PARTS]: Awaited<ReturnType<(typeof PARTS)[Name]>> };
