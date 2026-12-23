// /websites/:websiteId/revenue: what the site's visitors paid, in one currency at a time.
import { GET as chartRoute } from '@/app/api/websites/[websiteId]/revenue/chart/route';
import { GET as metricsRoute } from '@/app/api/websites/[websiteId]/revenue/metrics/route';
import { GET as sessionsRoute } from '@/app/api/websites/[websiteId]/revenue/sessions/route';
import { GET as statsRoute } from '@/app/api/websites/[websiteId]/revenue/stats/route';
import { CHART_COLORS, CURRENCIES } from '@/lib/constants';
import { formatLongCurrency } from '@/lib/format';
import { t } from '../../lib/i18n.ts';
import { barChart, linesOf, timeline, type ChartView } from '../charts.ts';
import { metricLabel, type MetricRow } from '../metric-rows.ts';
import { prefs } from '../prefs.ts';
import { sectionOf, type Section } from '../section.ts';
import { loadControls, loadHeader, metric, type Metric } from './overview.ts';
import { sessionsGrid } from './sessions.ts';

type Point = { readonly x: string; readonly t: string; readonly y: number };
const MOST = 10;
const words = (key: string) => t(`label.${key}`);

function chartOf(section: Section, rows: readonly Point[], currency: string, cumulative: boolean): ChartView {
	const { dates } = section;
	const money = (value: number) => formatLongCurrency(value, currency);
	const named = linesOf(
		rows.map(({ x, t, y }) => ({ x, t, y: Number(y) })),
		[...new Set(rows.map(({ x }) => x))],
	);
	if (!cumulative)
		return barChart(
			dates,
			named.map((line) => ({ ...line, tip: (value: number) => `${money(value)} ${line.label}` })),
			{ stacked: true, opens: true },
		);
	const label = words('revenue');
	const sums = new Map<string, number>();
	for (const { t, y } of rows) sums.set(t, (sums.get(t) ?? 0) + Number(y));
	const chart = barChart(
		dates,
		rows.length
			? [
					{
						kind: 'revenue',
						label,
						color: CHART_COLORS[0],
						drawn: 'area',
						rows: [...sums].map(([x, y]) => ({ x, y })),
					},
				]
			: [],
		{ opens: true },
	);
	const times = timeline(dates, dates.unit);
	let total = 0;
	// The line ends where the clock is
	return {
		...chart,
		series: chart.series.map((one) => {
			const values = one.values.map((value, i) => (times[i]! > dates.now ? null : (total += value ?? 0)));
			return { ...one, values, tips: values.map((value) => `${money(value ?? 0)} ${label}`) };
		}),
	};
}

/** The sources or places that brought the most, with their share of all. */
async function listOf(section: Section, type: string, currency: string, total: number): Promise<MetricRow[]> {
	const rows = await section.get<{ name: string; value: number; country?: string }[]>(metricsRoute, {
		...section.asked,
		type,
		currency,
	});
	return rows.slice(0, MOST).map(({ name, value, country }) => ({
		...metricLabel(type, name, { country }, section),
		count: Number(value),
		shown: formatLongCurrency(Number(value), currency),
		percent: total > 0 ? (Number(value) / total) * 100 : 0,
		kind: 'money',
		unit: currency,
	}));
}

const statsOf = (section: Section, currency: string) =>
	section.get(statsRoute, { ...section.asked, currency, compare: section.dates.compare });

export async function revenueRows(
	section: Section,
	type: string,
	currency = prefs().currency,
): Promise<{ readonly type: string; readonly rows: readonly MetricRow[] }> {
	const { sum } = await statsOf(section, currency);
	return { type, rows: await listOf(section, type, currency, Number(sum) || 0) };
}

function metricsOf(section: Section, total: any, currency: string): Metric[] {
	const { comparison: old } = total;
	const show = !section.dates.isAllTime && section.dates.hasComparison;
	const money = (key: string, label: string, note = ''): Metric => ({
		...metric(key, words(label), total[key], old ? (old[key] ?? 0) : total[key], 'money', show, false, currency),
		note,
	});
	const count = (key: string, label: string): Metric =>
		metric(key, words(label), total[key], old ? old[key] : total[key], 'number', show);
	return [
		money('sum', 'total'),
		money('average', 'aov', 'Average Order Value\n(Total Revenue / Orders)'),
		money('arpu', 'arpu', 'Average Revenue Per User\n(Total Revenue / All Sessions)'),
		count('count', 'orders'),
		count('unique_count', 'uniqueCustomers'),
	];
}

/** The numbers and the chart alone, for a tile of a board. */
export const revenueMetrics = async (section: Section, currency: string): Promise<Metric[]> =>
	metricsOf(section, await statsOf(section, currency), currency);
export async function revenueChart(section: Section, currency: string): Promise<ChartView> {
	const { chart } = await section.get<{ chart: Point[] }>(chartRoute, { ...section.asked, currency });
	return { ...chartOf(section, chart, currency, false), opens: [] };
}

export async function loadRevenue(
	websiteId: string,
	home: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const section = sectionOf(websiteId, `${home}/revenue`, search, shareToken);
	const { dates, asked, query } = section;
	const { currency } = prefs();
	const stats = statsOf(section, currency);
	const lists = stats.then(({ sum }) =>
		Promise.all([
			listOf(section, 'referrer', currency, Number(sum) || 0),
			listOf(section, 'country', currency, Number(sum) || 0),
		]),
	);
	const [header, controls, total, { chart }, [sources, places], customers] = await Promise.all([
		loadHeader(websiteId, home, shareToken),
		loadControls(websiteId, query, dates, { canFilter, shareToken }),
		stats,
		section.get<{ chart: Point[] }>(chartRoute, { ...asked, currency }),
		lists,
		section.maybe(sessionsRoute, { ...section.paged, currency, search: query.search }),
	]);
	const mode = query.revenueChart === 'cumulative' ? 'cumulative' : 'period';
	return {
		header,
		controls,
		currency,
		currencies: CURRENCIES.map(({ id, name }) => ({ id, label: `${id} — ${name}` })),
		metrics: metricsOf(section, total, currency),
		mode,
		chart: chartOf(section, chart, currency, mode === 'cumulative'),
		panels: [
			{
				key: 'sources',
				title: words('sources'),
				rows: sources,
				tabs: [
					{ id: 'referrer', label: words('referrers'), column: words('referrer') },
					{ id: 'channel', label: words('channels'), column: words('channel') },
				],
			},
			{
				key: 'location',
				title: words('location'),
				rows: places,
				tabs: [
					{ id: 'country', label: words('countries'), column: words('country') },
					{ id: 'region', label: words('regions'), column: words('region') },
				],
			},
		],
		/** Not for a share link that does not show single visits. */
		customers: customers ? sessionsGrid(section, customers, { query, canSearch: true }) : null,
	};
}
export type RevenueView = Awaited<ReturnType<typeof loadRevenue>>;
