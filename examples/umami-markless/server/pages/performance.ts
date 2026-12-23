// /websites/:websiteId/performance: how fast the site's pages were for their visitors (the web vitals).
import { GET as chartRoute } from '@/app/api/websites/[websiteId]/performance/chart/route';
import { GET as metricsRoute } from '@/app/api/websites/[websiteId]/performance/metrics/route';
import { GET as statsRoute } from '@/app/api/websites/[websiteId]/performance/stats/route';
import { CHART_COLORS, WEB_VITALS_THRESHOLDS } from '@/lib/constants';
import { formatLongNumber } from '@/lib/format';
import { t } from '../../lib/i18n.ts';
import { WRITE } from '../../lib/numbers.ts';
import { barChart, type ChartView } from '../charts.ts';
import { metricLabel, type MetricRow } from '../metric-rows.ts';
import { sectionOf, type Section } from '../section.ts';
import { loadControls, loadHeader } from './overview.ts';

const NAMES = {
	lcp: 'Largest Contentful Paint',
	inp: 'Interaction to Next Paint',
	cls: 'Cumulative Layout Shift',
	fcp: 'First Contentful Paint',
	ttfb: 'Time to First Byte',
};
export const PERCENTILES = [
	{ value: 'p50', label: 'p50 — Median' },
	{ value: 'p75', label: 'p75 — 75th Percentile' },
	{ value: 'p95', label: 'p95 — 95th Percentile' },
] as const;
type Name = keyof typeof NAMES;
type Percentile = (typeof PERCENTILES)[number]['value'];
type Each<T> = Readonly<Record<Percentile, T>>;
const each = <T>(make: (percentile: Percentile) => T): Each<T> => ({
	p50: make('p50'),
	p75: make('p75'),
	p95: make('p95'),
});
const nameOf = (text: string): Name => (text in NAMES ? (text as Name) : 'lcp');
const kindOf = (name: Name) => (name === 'cls' ? 'score' : 'ms');
const words = (key: string) => t(`label.${key}`);

export type Reading = {
	readonly value: number;
	readonly text: string;
	readonly look: 'good' | 'warning' | 'danger';
	readonly rating: string;
};
export type Vital = {
	readonly key: Name;
	readonly label: string;
	readonly kind: string;
	readonly readings: Each<Reading>;
};

function readingOf(name: Name, value: number): Reading {
	const { good, poor } = WEB_VITALS_THRESHOLDS[name];
	const look = value <= good ? 'good' : value <= poor ? 'warning' : 'danger';
	return {
		value,
		text: WRITE[kindOf(name)]!(value, ''),
		look,
		rating: words({ good: 'good', warning: 'needs-improvement', danger: 'poor' }[look]),
	};
}

export type VitalChart = { readonly metric: string; readonly name: string; readonly chart: ChartView };
export async function performanceChart(section: Section, metric: string): Promise<VitalChart> {
	const name = nameOf(metric);
	const { chart } = await section.get<{ chart: any[] }>(chartRoute, { ...section.asked, metric: name });
	const lines = PERCENTILES.map(({ value: key }, i) => ({
		kind: key,
		label: key,
		color: CHART_COLORS[i],
		drawn: 'line' as const,
		rows: chart.map((row) => ({ x: row.t, y: Number(row[key]) })),
	}));
	return {
		metric: name,
		name: NAMES[name],
		chart: barChart(section.dates, lines, { opens: true, axis: name === 'cls' ? 'score' : 'time' }),
	};
}

export type VitalRows = {
	readonly metric: string;
	readonly type: string;
	readonly column: string;
	readonly rows: Each<readonly MetricRow[]>;
};
export async function performanceRows(section: Section, metric: string, type: string): Promise<VitalRows> {
	const name = nameOf(metric);
	const kind = name === 'cls' ? 'score' : 'seconds';
	const data = await section.get<any[]>(metricsRoute, { ...section.asked, metric: name, type });
	const label = (value: string) =>
		type === 'path'
			? { key: value, text: value, href: '', icon: '', glyph: '' as const, look: '' as const, external: '' }
			: metricLabel(type, value, {}, section);
	return {
		metric: name,
		type,
		column: words(name),
		rows: each((percentile) =>
			data
				.filter((row) => Number(row[percentile]) > 0)
				.slice(0, 20)
				.map((row): MetricRow => ({
					...label(row.name),
					count: Number(row[percentile]),
					shown: WRITE[kind]!(Number(row[percentile]), ''),
					percent: 0,
					kind,
				})),
		),
	};
}

export async function loadPerformance(
	websiteId: string,
	home: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const section = sectionOf(websiteId, `${home}/performance`, search, shareToken);
	const [header, controls, stats, chart, pages, places] = await Promise.all([
		loadHeader(websiteId, home, shareToken),
		loadControls(websiteId, section.query, section.dates, { canFilter, shareToken }),
		section.get(statsRoute, section.asked),
		performanceChart(section, 'lcp'),
		performanceRows(section, 'lcp', 'path'),
		performanceRows(section, 'lcp', 'device'),
	]);
	return {
		header,
		controls,
		percentiles: PERCENTILES,
		vitals: (Object.keys(NAMES) as Name[]).map((key): Vital => ({
			key,
			label: words(key),
			kind: kindOf(key),
			readings: each((percentile) => readingOf(key, Number(stats?.[key]?.[percentile] || 0))),
		})),
		samples: `${words('sample-size')}: ${formatLongNumber(stats?.count || 0)}`,
		chart,
		panels: [
			{
				key: 'pages',
				title: words('pages'),
				first: pages,
				tabs: [
					{ id: 'path', label: words('path') },
					{ id: 'title', label: words('page-title') },
				],
			},
			{
				key: 'environment',
				title: words('environment'),
				first: places,
				tabs: [
					{ id: 'device', label: words('device') },
					{ id: 'browser', label: words('browser') },
				],
			},
		],
	};
}
export type PerformanceView = Awaited<ReturnType<typeof loadPerformance>>;
