// The data a site sends along with its events or about its visitors: one property as a chart, and the rows that have it.
import {
	differenceInCalendarDays,
	format,
	formatDistance,
	startOfDay,
	startOfMonth,
	startOfWeek,
	startOfYear,
} from 'date-fns';
import { GET as eventArray } from '@/app/api/websites/[websiteId]/event-data-pivot/array-series/route';
import { GET as eventDate } from '@/app/api/websites/[websiteId]/event-data-pivot/date-series/route';
import { GET as eventNumbers } from '@/app/api/websites/[websiteId]/event-data-pivot/numeric-series/route';
import { GET as eventStats } from '@/app/api/websites/[websiteId]/event-data-pivot/numeric-stats/route';
import { GET as eventSeries } from '@/app/api/websites/[websiteId]/event-data-pivot/property-series/route';
import { GET as eventPivot } from '@/app/api/websites/[websiteId]/event-data-pivot/route';
import { GET as eventFields } from '@/app/api/websites/[websiteId]/event-data/properties/route';
import { GET as sessionArray } from '@/app/api/websites/[websiteId]/session-data/array-series/route';
import { GET as sessionDate } from '@/app/api/websites/[websiteId]/session-data/date-series/route';
import { GET as sessionNumbers } from '@/app/api/websites/[websiteId]/session-data/numeric-series/route';
import { GET as sessionStats } from '@/app/api/websites/[websiteId]/session-data/numeric-stats/route';
import { GET as sessionFields } from '@/app/api/websites/[websiteId]/session-data/properties/route';
import { GET as sessionSeries } from '@/app/api/websites/[websiteId]/session-data/property-series/route';
import { GET as sessionPivot } from '@/app/api/websites/[websiteId]/session-data-pivot/route';
import { DATA_TYPE } from '@/lib/constants';
import { formatDate } from '@/lib/date';
import { getDateLocale } from '@/lib/lang';
import { serializePropertyFilters } from '@/lib/params';
import { t } from '../../lib/i18n.ts';
import { barChart, linesOf, type ChartView } from '../charts.ts';
import { gridOf, type GridView } from '../grid.ts';
import type { MetricRow } from '../metric-rows.ts';
import { prefs } from '../prefs.ts';
import type { Section } from '../section.ts';
import { faceCell } from '../session-cells.ts';
import { plainRows, type Slice, slicesOf, withShares } from '../slices.ts';
import { metric, type Metric } from './overview.ts';

/** `event` is '' for what a site says about its visitors. */
export type Field = { readonly event: string; readonly name: string; readonly type: number };
export type Fact = { readonly key: string; readonly label: string; readonly text: string; readonly hint: string };
export type PropertyView = {
	readonly metrics: readonly Metric[];
	readonly facts: readonly Fact[];
	readonly chart: ChartView;
	readonly rows: readonly MetricRow[];
	readonly slices: readonly Slice[];
	readonly listed: boolean;
};

/** Which property is asked for, and what else its events have to hold. */
export type Wanted = {
	readonly source: 'event' | 'session';
	readonly event: string;
	readonly name: string;
	readonly type: number;
	readonly filters: string;
};

const ROUTES = {
	event: { array: eventArray, date: eventDate, numbers: eventNumbers, stats: eventStats, series: eventSeries },
	session: {
		array: sessionArray,
		date: sessionDate,
		numbers: sessionNumbers,
		stats: sessionStats,
		series: sessionSeries,
	},
};

function wantedQuery({ source, event, name, filters }: Wanted): Record<string, unknown> {
	return {
		...(source === 'event' && { eventName: event }),
		propertyName: name,
		...serializePropertyFilters(JSON.parse(filters || '[]')),
	};
}

export async function loadProperty(section: Section, wanted: Wanted): Promise<PropertyView> {
	const { source, type } = wanted;
	const routes = ROUTES[source];
	const asked = { ...section.asked, ...wantedQuery(wanted) };
	if (type === DATA_TYPE.number)
		return numbers(
			section,
			await Promise.all([
				section.get(routes.numbers, { ...asked, metric: 'sum' }),
				section.get(routes.numbers, { ...asked, metric: 'avg' }),
				section.get(routes.stats, asked),
			]),
		);
	if (type === DATA_TYPE.date) return days(section, await section.get(routes.date, asked));
	const series: { x: string; t: string; y: number }[] = await section.get(
		type === DATA_TYPE.array ? routes.array : routes.series,
		asked,
	);
	const totals = new Map<string, number>();
	for (const { x, y } of series) totals.set(x, (totals.get(x) ?? 0) + y);
	const counted = [...totals].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
	const chart = barChart(
		section.dates,
		linesOf(
			series,
			counted.map(({ label }) => label),
		),
		{ stacked: true },
	);
	return {
		metrics: [],
		facts: [],
		chart,
		rows: plainRows(withShares(counted)),
		slices: slicesOf(counted),
		listed: true,
	};
}

function numbers({ dates }: Section, [sums, averages, stats]: any[]): PropertyView {
	const rows = (list: { t: string; y: number }[]) => list.map(({ t, y }) => ({ x: t, y }));
	const card = (key: string, label: string) => metric(key, label, Number(stats?.[key] ?? 0), 0, 'number', false);
	return {
		metrics: [
			card('total', t('label.total')),
			card('average', t('label.average')),
			card('median', 'Median'),
			card('max', t('label.max')),
			card('min', t('label.min')),
		],
		facts: [],
		chart: barChart(dates, [
			{ kind: 'visitors', label: t('label.sum'), rows: rows(sums) },
			{ kind: 'views', label: t('label.average'), rows: rows(averages) },
		]),
		rows: [],
		slices: [],
		listed: false,
	};
}

function dateOf(value: string): Date | null {
	const [day = '', time = '00:00:00'] = value
		.trim()
		.replace(' ', 'T')
		.replace(/Z$/, '')
		.replace(/\.\d+$/, '')
		.split('T');
	const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
	const [hour = 0, minute = 0, second = 0] = time.split(':').map(Number);
	const parsed = new Date(year, month - 1, date, hour, minute, second);
	return Number.isNaN(+parsed) ? null : parsed;
}

const unitFor = (days: number): string => (days <= 45 ? 'day' : days <= 180 ? 'week' : days <= 730 ? 'month' : 'year');

/** Dates as values: on which days they fall, whatever the page's own range (the original's PropertyDateChart). */
function days({ dates }: Section, series: readonly { t: string; y: number }[]): PropertyView {
	const { locale } = prefs();
	const words = getDateLocale(locale) as any;
	const found = series
		.flatMap(({ t, y }) => {
			const date = dateOf(t);
			return date ? [{ date, y }] : [];
		})
		.sort((a, b) => +a.date - +b.date);
	const total = series.reduce((sum, { y }) => sum + y, 0);
	const [first, last] = [found[0]?.date, found.at(-1)?.date];
	const unit = first && last ? unitFor(differenceInCalendarDays(last, first)) : 'day';
	const start = {
		day: startOfDay,
		week: (date: Date) => startOfWeek(date, { locale: words }),
		month: startOfMonth,
		year: startOfYear,
	}[unit]!;
	const sums = (key: (date: Date) => string) => {
		const all = new Map<string, number>();
		for (const { date, y } of found) all.set(key(date), (all.get(key(date)) ?? 0) + y);
		return all;
	};
	const bars = [...sums((date) => format(start(date), "yyyy-MM-dd'T'HH:mm:ss"))].map(([x, y]) => ({ x, y }));
	const byWeekday = sums((date) => String(date.getDay()));
	const from = words?.options?.weekStartsOn ?? 0;
	const week =
		found.length && total
			? Array.from({ length: 7 }, (_, i) => (from + i) % 7).map((day) => ({
					label: format(new Date(2026, 0, 4 + day), 'EEEE', { locale: words }),
					count: byWeekday.get(String(day)) ?? 0,
					percent: (100 * (byWeekday.get(String(day)) ?? 0)) / total,
				}))
			: [];
	const topWeekday = week.toSorted((a, b) => b.count - a.count)[0];
	const [topDay, topCount = 0] =
		[...sums((date) => format(date, 'yyyy-MM-dd'))].sort(([a, x], [b, y]) => y - x || (a < b ? 1 : -1))[0] ?? [];
	const share = (count: number) => `${count.toLocaleString(locale)} count - ${Math.round((count / total) * 100)}%`;
	const day = (key: string, label: string, date?: Date): Fact => ({
		key,
		label,
		text: date ? formatDate(date, 'PP', locale) : 'None',
		hint: date ? formatDistance(date, dates.now, { addSuffix: true }) : '',
	});
	return {
		metrics: [],
		facts: [
			{
				key: 'weekday',
				label: 'Top weekday',
				text: topWeekday?.label ?? 'None',
				hint: topWeekday ? share(topWeekday.count) : '',
			},
			{
				key: 'date',
				label: 'Top date',
				text: topDay ? formatDate(dateOf(topDay)!, 'PP', locale) : 'None',
				hint: topDay ? share(topCount) : '',
			},
			day('first', 'Earliest date', first),
			day('last', 'Latest date', last),
		],
		chart: barChart({ unit, startDate: first ?? new Date(), endDate: last ?? new Date() }, [
			{ kind: 'visitors', label: t('label.count'), rows: bars },
		]),
		rows: plainRows(week),
		slices: slicesOf(week),
		listed: true,
	};
}

/** The events (or visits) that hold the property, one column for each property sent with them. */
export async function propertyRows(section: Section, wanted: Wanted): Promise<GridView & { readonly wide: string }> {
	const { source, event } = wanted;
	const more = wantedQuery(wanted);
	const [list, fields] = await Promise.all([
		section.get(source === 'event' ? eventPivot : sessionPivot, {
			...section.paged,
			...more,
			...(source === 'event' && { propertyName: undefined }),
		}),
		section.get(source === 'event' ? eventFields : sessionFields, {
			...section.asked,
			...(source === 'session' && more),
		}),
	]);
	const names = [
		...new Set<string>(
			fields
				.filter((field: any) => source === 'session' || field.eventName === event)
				.map((field: any) => field.propertyName),
		),
	];
	const session = { key: 'session', label: t('label.session'), width: '72px' };
	const properties = names.map((name) => ({ key: `p:${name}`, label: name, width: '160px' }));
	const created = { key: 'created', label: t('label.created'), width: '180px' };
	const columns =
		source === 'event'
			? [session, { key: 'path', label: t('label.path'), width: '220px' }, ...properties, created]
			: [session, ...properties, { key: 'distinct', label: 'Distinct ID', width: '220px' }, created];
	const grid = gridOf(
		list,
		columns,
		(row) => ({
			session: faceCell(section, row.sessionId),
			path: row.urlPath,
			distinct: row.distinctId,
			created: { date: row.createdAt },
			...Object.fromEntries(
				row.propertyKeys.map((key: string, i: number) => [`p:${key}`, row.propertyValues[i] ?? '']),
			),
		}),
		{ query: section.query },
	);
	const { data, count, pageSize } = list;
	return {
		...grid,
		rows: grid.rows.map((row, i) => ({ ...row, key: `${data[i].eventId ?? data[i].sessionId}` })),
		pager: count > pageSize ? grid.pager : null,
		wide: `${72 + 220 + 180 + names.length * 160}px`,
	};
}
