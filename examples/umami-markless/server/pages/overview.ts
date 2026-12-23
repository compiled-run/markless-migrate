// /websites/:websiteId (and a share link's overview): every number and chart of the page from one read, so a changed
// range or filter changes them together. The original asks fifteen times when it opens and nine times per change.
import { addDays, addHours, startOfDay, startOfWeek } from 'date-fns';
import { GET as activeRoute } from '@/app/api/websites/[websiteId]/active/route';
import { GET as annotationsRoute } from '@/app/api/websites/[websiteId]/annotations/route';
import { GET as rangeRoute } from '@/app/api/websites/[websiteId]/daterange/route';
import { GET as metricsRoute } from '@/app/api/websites/[websiteId]/metrics/route';
import { GET as pageviewsRoute } from '@/app/api/websites/[websiteId]/pageviews/route';
import { GET as websiteRoute } from '@/app/api/websites/[websiteId]/route';
import { GET as segmentRoute } from '@/app/api/websites/[websiteId]/segments/[segmentId]/route';
import { GET as weeklyRoute } from '@/app/api/websites/[websiteId]/sessions/weekly/route';
import { GET as statsRoute } from '@/app/api/websites/[websiteId]/stats/route';
import { ISO_COUNTRIES } from '@/lib/constants';
import onMap from '@/generated/countries.json';
import { formatDate } from '@/lib/date';
import { percentFilter } from '@/lib/filters';
import { formatLongCurrency, formatLongNumber, formatShortTime } from '@/lib/format';
import { getDateLocale } from '@/lib/lang';
import { t } from '../../lib/i18n.ts';
import { ask, askMaybe } from '../ask.ts';
import { chartOf } from '../charts.ts';
import { dateControl, datesOf, type Dates } from '../dates.ts';
import { filterQuery, filtersOf } from '../filters.ts';
import { queryOf, type ListQuery } from '../lists.ts';
import { metricRows, type Place } from '../metric-rows.ts';
import { prefs } from '../prefs.ts';
import { favicon } from './websites.ts';

export type Metric = {
	readonly key: string;
	readonly label: string;
	readonly value: number;
	readonly title: string;
	readonly text: string;
	readonly kind: 'number' | 'percent' | 'time' | 'money';
	readonly unit?: string;
	/** What the number is, where its name does not say it. */
	readonly note?: string;
	readonly change: {
		readonly percent: number;
		readonly text: string;
		readonly title: string;
		readonly look: 'good' | 'bad';
		readonly way: 'up' | 'down' | '';
	} | null;
};

const WRITE = {
	number: formatLongNumber,
	percent: (n: number) => `${Math.round(+n)}%`,
	money: (n: number, unit: string) => formatLongCurrency(n, unit),
	time: (n: number) => `${+n < 0 ? '-' : ''}${formatShortTime(Math.abs(~~n), ['m', 's'], ' ')}`,
};

/** One card of the numbers bar, with how it changed against the period before (the original's MetricCard). */
export function metric(
	key: string,
	label: string,
	value: number,
	before: number,
	kind: Metric['kind'],
	showChange: boolean,
	lessIsBetter = false,
	unit = '',
): Metric {
	const change = value - before;
	const percent = Number(before !== 0 ? (change / before) * 100 : value !== 0 ? 100 : 0) || 0;
	const good = lessIsBetter ? change < 0 : change >= 0;
	return {
		key,
		label,
		value: Number(value) || 0,
		title: String(value),
		text: WRITE[kind](Number(value) || 0, unit),
		kind,
		...(unit && { unit }),
		change: showChange
			? {
					percent,
					text: `${Math.abs(~~percent)}%`,
					title: WRITE[kind](change, unit),
					look: good ? 'good' : 'bad',
					way: change === 0 || Number.isNaN(change) ? '' : change > 0 ? 'up' : 'down',
				}
			: null,
	};
}

export function metricsOf(stats: any, dates: Dates): Metric[] {
	const { visitors, visits, pageviews, bounces, totaltime, comparison: old } = stats;
	const show = !dates.isAllTime && dates.hasComparison;
	const bounce = (all: number, one: number) => (Math.min(all, one) / all) * 100;
	return [
		metric('visitors', t('label.visitors'), visitors, old.visitors, 'number', show),
		metric('visits', t('label.visits'), visits, old.visits, 'number', show),
		metric('views', t('label.views'), pageviews, old.pageviews, 'number', show),
		metric(
			'bounce',
			t('label.bounce-rate'),
			bounce(visits, bounces),
			bounce(old.visits, old.bounces),
			'percent',
			show,
			true,
		),
		metric('duration', t('label.visit-duration'), totaltime / visits, old.totaltime / old.visits, 'time', show),
	];
}

export type WeekView = {
	readonly days: readonly string[];
	readonly hours: readonly string[];
	readonly columns: readonly {
		readonly key: number;
		readonly cells: readonly { readonly key: number; readonly share: number; readonly tip: string }[];
	}[];
};

/** Visitors by weekday and hour, the week starting where the visitor's language starts it. */
export function weekOf(data: readonly (readonly number[])[]): WeekView {
	const { locale, clock } = prefs();
	const dates = { locale: getDateLocale(locale) } as any;
	const first = dates.locale?.options?.weekStartsOn ?? 0;
	const order = Array.from({ length: 7 }, (_, i) => (first + i) % 7);
	const sunday = startOfWeek(new Date());
	const top = Math.max(...data.flat(), 0);
	return {
		days: order.map((day) => formatDate(addDays(sunday, day), 'EEE', locale)),
		hours: Array.from({ length: 24 }, (_, hour) =>
			formatDate(addHours(startOfDay(sunday), hour), clock === '24h' ? 'H' : 'haaa', locale),
		),
		columns: order.map((day) => ({
			key: day,
			cells: (data[day] ?? []).map((count, key) => ({
				key,
				share: top ? count / top : 0,
				tip: count > 0 ? `${t('label.visitors')}: ${formatLongNumber(count)}` : '',
			})),
		})),
	};
}

export type Country = { readonly id: string; readonly code: string; readonly share: number; readonly count: string };

export function worldOf(rows: readonly any[]): Country[] {
	const found = new Map(percentFilter(rows as any[]).map((row: any) => [row.x, row]));
	return (onMap as string[])
		.map((id) => [id, (ISO_COUNTRIES as Record<string, string>)[id] ?? ''] as const)
		.map(([id, code]) => ({
			id,
			code,
			share: found.has(code) ? Math.round(found.get(code)!.z * 10) / 1000 : -1,
			count: formatLongNumber(found.get(code)?.y ?? 0),
		}));
}

export const PANELS = [
	{
		key: 'pages',
		title: 'label.pages',
		tabs: [
			['path', 'label.path', 'label.path'],
			['fullPath', 'label.url', 'label.url'],
			['entry', 'label.entry', 'label.path'],
			['exit', 'label.exit', 'label.path'],
		],
	},
	{
		key: 'sources',
		title: 'label.sources',
		tabs: [
			['referrer', 'label.referrers', 'label.referrer'],
			['channel', 'label.channels', 'label.channel'],
		],
	},
	{
		key: 'environment',
		title: 'label.environment',
		tabs: [
			['browser', 'label.browsers', 'label.browser'],
			['os', 'label.os', 'label.os'],
			['device', 'label.devices', 'label.device'],
		],
	},
	{
		key: 'location',
		title: 'label.location',
		tabs: [
			['country', 'label.countries', 'label.country'],
			['region', 'label.regions', 'label.region'],
			['city', 'label.cities', 'label.city'],
		],
	},
] as const;

export async function loadHeader(websiteId: string, base: string, shareToken?: string) {
	const [site, active] = await Promise.all([
		ask(websiteRoute, { websiteId }, {}, shareToken),
		askMaybe(activeRoute, { websiteId }, {}, shareToken),
	]);
	return {
		id: websiteId,
		name: site.name as string,
		domain: (site.domain ?? '') as string,
		icon: favicon(site.domain),
		href: base,
		edit: `${base}/settings`,
		active: (active?.visitors ?? 0) as number,
		live: `${base}/realtime`,
	};
}
export type HeaderView = Awaited<ReturnType<typeof loadHeader>>;

/** The date and filter controls of a page about one site. A share can be closed to filters. */
export async function loadControls(
	websiteId: string,
	query: ListQuery,
	dates: Dates,
	{
		events = false,
		canFilter = true,
		shareToken,
	}: { events?: boolean; canFilter?: boolean; shareToken?: string } = {},
) {
	const saved = query.segment || query.cohort;
	const [allTime, segment] = await Promise.all([
		askMaybe(rangeRoute, { websiteId }, {}, shareToken),
		saved ? askMaybe(segmentRoute, { websiteId, segmentId: saved }, {}, shareToken) : undefined,
	]);
	return {
		websiteId,
		canFilter,
		date: dateControl(dates, query, allTime),
		filters: filtersOf(query, { events, named: segment?.name }),
	};
}
export type ControlsView = Awaited<ReturnType<typeof loadControls>>;

export async function loadOverview(
	websiteId: string,
	base: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const query = queryOf(search);
	const dates = datesOf(query);
	const asked = { ...dates.asked, ...filterQuery(query), search: undefined };
	const place: Place = { path: base, query };
	const params = { websiteId };
	const metrics = (type: string, limit?: number) => ask(metricsRoute, params, { ...asked, type, limit }, shareToken);
	const [header, controls, stats, views, notes, week, world, ...lists] = await Promise.all([
		loadHeader(websiteId, base, shareToken),
		loadControls(websiteId, query, dates, { shareToken, canFilter }),
		ask(statsRoute, params, asked, shareToken),
		ask(pageviewsRoute, params, asked, shareToken),
		askMaybe(annotationsRoute, params, { startAt: asked.startAt, endAt: asked.endAt, pageSize: 1000 }, shareToken),
		ask(weeklyRoute, params, asked, shareToken),
		metrics('country'),
		...PANELS.map(({ tabs }) => metrics(tabs[0][0], 10)),
	]);
	return {
		header,
		controls,
		metrics: metricsOf(stats, dates),
		chart: chartOf(views, dates, notes?.data),
		week: weekOf(week),
		world: worldOf(world),
		panels: PANELS.map(({ key, title, tabs }, i) => ({
			key,
			title: t(title),
			tabs: tabs.map(([type, label, column]) => ({ type, label: t(label), column: t(column) })),
			rows: metricRows(tabs[0][0], lists[i], place),
		})),
		range: { startAt: asked.startAt, endAt: asked.endAt },
	};
}
export type OverviewView = Awaited<ReturnType<typeof loadOverview>>;
