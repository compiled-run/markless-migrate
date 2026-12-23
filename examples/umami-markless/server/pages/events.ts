// /websites/:websiteId/events: the numbers above, and one of three tabs: the chart, what happened, the data sent along.
import { GET as eventDataRoute } from '@/app/api/websites/[websiteId]/event-data/[eventId]/route';
import { GET as propertiesRoute } from '@/app/api/websites/[websiteId]/event-data/properties/route';
import { GET as metricsRoute } from '@/app/api/websites/[websiteId]/metrics/route';
import { GET as eventsRoute } from '@/app/api/websites/[websiteId]/events/route';
import { GET as seriesRoute } from '@/app/api/websites/[websiteId]/events/series/route';
import { GET as statsRoute } from '@/app/api/websites/[websiteId]/events/stats/route';
import { getDisplayValue } from '@/lib/data';
import { t } from '../../lib/i18n.ts';
import { barChart, linesOf, type ChartView } from '../charts.ts';
import { gridOf, type GridView } from '../grid.ts';
import { metricRows, type MetricRow } from '../metric-rows.ts';
import { nameOf } from '../names.ts';
import { prefs } from '../prefs.ts';
import { sectionOf, type Section } from '../section.ts';
import { faceCell, typeCell } from '../session-cells.ts';
import { loadControls, loadHeader, metric } from './overview.ts';
import type { Field } from './properties.ts';

export type EventsPart = {
	readonly tab: string;
	readonly chart?: ChartView;
	readonly rows?: readonly MetricRow[];
	readonly grid?: GridView;
	readonly fields?: readonly Field[];
};

const TOP = 50;

/** The bars alone, for a tile of a board. */
export const eventsChart = async (section: Section, limit: number | undefined): Promise<ChartView> =>
	barChart(section.dates, linesOf(await section.get(seriesRoute, { ...section.asked, limit })), { stacked: true });

async function chartPart(section: Section): Promise<EventsPart> {
	const [series, names] = await Promise.all([
		section.get(seriesRoute, { ...section.asked, limit: TOP }),
		section.get(metricsRoute, { ...section.asked, type: 'event', limit: TOP }),
	]);
	return {
		tab: 'chart',
		chart: barChart(section.dates, linesOf(series), { stacked: true, opens: true }),
		rows: metricRows('event', names, section),
	};
}

const KINDS: Readonly<Record<string, number>> = { views: 1, events: 2 };

export async function activityGrid(section: Section, kind: string): Promise<GridView> {
	const list = await section.get(eventsRoute, { ...section.paged, eventType: KINDS[kind] });
	const words = (key: string) => t(`label.${key}`);
	return gridOf(
		list,
		[
			{ key: 'event', label: words('event'), width: '2fr' },
			{ key: 'session', label: words('session'), width: '80px' },
			{ key: 'location', label: words('location') },
			{ key: 'browser', label: words('browser'), width: '140px' },
			{ key: 'device', label: words('device'), width: '140px' },
			{ key: 'created', label: words('created'), width: '140px' },
		],
		(row) => ({
			event: {
				lead: t(row.eventName ? 'message.triggered-event' : 'message.viewed-page'),
				glyph: row.eventName ? 'event' : 'view',
				text: row.eventName || row.urlPath,
				look: 'bold',
				...(!row.eventName && { href: `//${row.hostname}${row.urlPath}`, out: true }),
				data: row.hasData > 0 ? row.id : '',
			},
			session: faceCell(section, row.sessionId),
			location: typeCell(
				'country',
				row.country,
				`${row.city ? `${row.city}, ` : ''}${nameOf(row.country, 'country')}`,
			),
			browser: typeCell('browser', row.browser),
			device: typeCell('device', row.device),
			created: { date: row.createdAt },
		}),
		{ query: section.query, canSearch: true },
	);
}

async function fieldsPart(section: Section): Promise<EventsPart> {
	const rows = await section.get(propertiesRoute, section.asked);
	return {
		tab: 'properties',
		fields: rows.map(({ eventName, propertyName, dataType }: any) => ({
			event: eventName,
			name: propertyName,
			type: dataType,
		})),
	};
}

export const eventsPart = async (section: Section, tab: string): Promise<EventsPart> =>
	tab === 'activity'
		? { tab, grid: await activityGrid(section, 'all') }
		: tab === 'properties'
			? fieldsPart(section)
			: chartPart(section);

/** What came with one event. */
export async function eventData(section: Section, eventId: string) {
	const rows = await section.get(eventDataRoute, section.asked, { eventId });
	return rows.map((row: any) => ({ key: row.dataKey as string, text: getDisplayValue(row) }));
}

export async function eventsMetrics(section: Section) {
	const { data } = await section.get(statsRoute, section.asked);
	const show = !section.dates.isAllTime && section.dates.hasComparison;
	const number = (key: string, label: string) =>
		metric(key, t(`label.${label}`), data[key], data.comparison[key], 'number', show);
	return [
		number('visitors', 'visitors'),
		number('visits', 'visits'),
		number('events', 'events'),
		number('uniqueEvents', 'unique-events'),
	];
}

export async function loadEvents(
	websiteId: string,
	home: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const section = sectionOf(websiteId, `${home}/events`, search, shareToken);
	const { dates } = section;
	const [header, controls, metrics, part] = await Promise.all([
		loadHeader(websiteId, home, shareToken),
		loadControls(websiteId, section.query, dates, { events: true, canFilter, shareToken }),
		eventsMetrics(section),
		eventsPart(section, prefs().tabs.events || 'chart'),
	]);
	return { header, controls, metrics, part };
}
export type EventsView = Awaited<ReturnType<typeof loadEvents>>;
