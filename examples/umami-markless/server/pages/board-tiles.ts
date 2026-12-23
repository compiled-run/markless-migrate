// What one tile of a board shows. Every tile is read with the board's own range and filters, for the visitor (or the
// holder of the board's share link), through the routes the site's own pages use.
import { GET as activeRoute } from '@/app/api/websites/[websiteId]/active/route';
import { GET as eventValuesRoute } from '@/app/api/websites/[websiteId]/event-data/values/route';
import { GET as funnelRoute } from '@/app/api/websites/[websiteId]/funnels/[funnelId]/route';
import { GET as goalRoute } from '@/app/api/websites/[websiteId]/goals/[goalId]/route';
import { GET as linkRoute } from '@/app/api/links/[linkId]/route';
import { GET as metricsRoute } from '@/app/api/websites/[websiteId]/metrics/route';
import { GET as pageviewsRoute } from '@/app/api/websites/[websiteId]/pageviews/route';
import { GET as pixelRoute } from '@/app/api/pixels/[pixelId]/route';
import { GET as statsRoute } from '@/app/api/websites/[websiteId]/stats/route';
import { GET as utmRoute } from '@/app/api/websites/[websiteId]/utm/metrics/route';
import { GET as websiteRoute } from '@/app/api/websites/[websiteId]/route';
import { GET as weeklyRoute } from '@/app/api/websites/[websiteId]/sessions/weekly/route';
import { getOtherTotal, getPropertyTableData } from '@/components/property-data/getPropertyTableData';
import { DATA_TYPE } from '@/lib/constants';
import type { Config, Entity } from '../../lib/board-parts.ts';
import { NO_TILE } from '../../lib/empty.ts';
import { t } from '../../lib/i18n.ts';
import { ask, AskError } from '../ask.ts';
import { chartOf, type ChartView } from '../charts.ts';
import { metricRows, type MetricRow } from '../metric-rows.ts';
import { prefs } from '../prefs.ts';
import type { Section } from '../section.ts';
import { plainRows, slicesOf, withShares, type Slice } from '../slices.ts';
import { conversionOf, type Step } from './conversions.ts';
import { eventsChart, eventsMetrics } from './events.ts';
import { metricsOf, weekOf, worldOf, type Country, type Metric, type WeekView } from './overview.ts';
import { loadRealtime } from './realtime.ts';
import { revenueChart, revenueMetrics, revenueRows } from './revenue.ts';
import { trackedMetrics } from './tracked.ts';
import { favicon } from './websites.ts';

export type TileView = {
	readonly kind:
		| 'metrics'
		| 'chart'
		| 'bars'
		| 'list'
		| 'pie'
		| 'steps'
		| 'world'
		| 'week'
		| 'text'
		| 'online'
		| 'note'
		| 'none';
	readonly metrics: readonly Metric[];
	readonly chart: ChartView;
	readonly rows: readonly MetricRow[];
	readonly slices: readonly Slice[];
	/** The heads of the list's columns, or a note's words. */
	readonly title: string;
	readonly text: string;
	readonly of: 'goals' | 'funnels';
	readonly name: string;
	readonly strict: boolean;
	readonly steps: readonly Step[];
	readonly world: readonly Country[];
	readonly week: WeekView;
	/** A note about a goal or funnel that has to be chosen again. */
	readonly broken: boolean;
};

const OTHER = '#a0a0a0';
const note = (title: string, text = '', broken = false): TileView => ({
	...NO_TILE,
	kind: 'note',
	title,
	text,
	broken,
});

export type Badge = {
	readonly kind: 'website' | 'pixel' | 'link';
	readonly name: string;
	readonly icon: string;
	readonly domain: string;
};
/** The site, link or pixel a tile is about; `null` when it is gone or not for this visitor. */
export async function entityOf({ entityType, entityId }: Entity, shareToken?: string): Promise<Badge | null> {
	const one = {
		website: [websiteRoute, { websiteId: entityId }],
		pixel: [pixelRoute, { pixelId: entityId }],
		link: [linkRoute, { linkId: entityId }],
	} as const;
	const [route, params] = one[entityType] ?? one.website;
	try {
		const found = await ask(route, params, {}, shareToken);
		// An administrator is answered with nothing about a site that is gone
		if (!found) return null;
		const { name, domain = '' } = found;
		return { kind: entityType, name, domain: domain ?? '', icon: entityType === 'website' ? favicon(domain) : '' };
	} catch (error) {
		if (error instanceof AskError && (error.status === 401 || error.status === 404)) return null;
		throw error;
	}
}

type Counts = readonly { readonly label: string; readonly count: number }[];
const pie = (title: string, metric: string, rows: readonly MetricRow[], counts: Counts, other = 0): TileView =>
	rows.length
		? {
				...NO_TILE,
				kind: 'pie',
				title,
				text: metric,
				rows,
				slices: [
					...slicesOf(counts),
					...(other ? [{ label: t('label.other'), count: other, color: OTHER }] : []),
				],
			}
		: note('', t('message.no-data-available'));

async function savedStep(section: Section, of: 'goals' | 'funnels', id: string, preview: boolean): Promise<TileView> {
	const word = of === 'goals' ? 'goal' : 'funnel';
	if (!id)
		return preview
			? note(`Select a ${word}`, `Choose a saved ${word} to preview.`)
			: note(`Reconnect ${word}`, `Choose a ${word} for this website.`, true);
	try {
		const report =
			of === 'goals'
				? await section.get(goalRoute, {}, { goalId: id })
				: await section.get(funnelRoute, {}, { funnelId: id });
		const { name, strict, steps } = await conversionOf(section, of, report);
		return { ...NO_TILE, kind: 'steps', of, name, strict, steps };
	} catch (error) {
		if (!(error instanceof AskError) || error.status >= 500) throw error;
		return note(
			`${of === 'goals' ? 'Goal' : 'Funnel'} unavailable`,
			`This saved ${word} is no longer available for the selected website.`,
		);
	}
}

async function eventProperty(
	section: Section,
	{ eventName, propertyName, limit, dataType }: NonNullable<Config['props']>,
): Promise<TileView> {
	if (!eventName || !propertyName) return note('', t('label.select-event'));
	const found = await section.get<{ value: unknown; total: number; grandTotal?: number }[]>(eventValuesRoute, {
		...section.asked,
		eventName,
		propertyName,
		...(Number(dataType) === DATA_TYPE.array && { dataType: DATA_TYPE.array }),
	});
	const totals = found
		.map(({ value, total }) => ({ value: String(value), total: Number(total) }))
		.sort((a, b) => b.total - a.total);
	const all = found.length ? Number(found[0]!.grandTotal) || undefined : undefined;
	const most = Number(limit) || 10;
	const items = getPropertyTableData(totals, most, all);
	return pie(String(propertyName), t('label.count'), plainRows(items), items, getOtherTotal(totals, most, all));
}

/** `domain` is the site's, for the links of the live tiles. */
export async function tileOf(
	section: Section,
	{ type, props = {} }: Config,
	kind: Entity['entityType'] | undefined,
	{ domain = '', preview = false }: { domain?: string; preview?: boolean } = {},
): Promise<TileView> {
	const { asked, dates, shareToken, websiteId } = section;
	const currency = String(props.currency || prefs().currency);
	switch (type) {
		case 'TextBlock':
			return { ...NO_TILE, kind: 'text', text: String(props.text ?? '') };
		case 'WebsiteMetricsBar': {
			const stats = await section.get(statsRoute, asked);
			return {
				...NO_TILE,
				kind: 'metrics',
				metrics: kind === 'website' ? metricsOf(stats, dates) : trackedMetrics(stats, dates),
			};
		}
		case 'EventsMetricsBar':
			return { ...NO_TILE, kind: 'metrics', metrics: await eventsMetrics(section) };
		case 'WebsiteChart':
			return {
				...NO_TILE,
				kind: 'chart',
				chart: { ...chartOf(await section.get(pageviewsRoute, asked), dates), opens: [] },
			};
		case 'EventsChart':
			return { ...NO_TILE, kind: 'bars', chart: await eventsChart(section, undefined) };
		case 'MetricsTable': {
			const metric = String(props.type || 'path');
			return {
				...NO_TILE,
				kind: 'list',
				rows: metricRows(
					metric,
					await section.get(metricsRoute, { ...asked, type: metric, limit: props.limit }),
					section,
				),
			};
		}
		case 'UTM': {
			const param = String(props.param || 'utm_source');
			const rows = (await section.get<{ utm: string; views: number }[]>(utmRoute, { ...asked, type: param }))
				.slice(0, Number(props.limit) || 10)
				.map(({ utm, views }) => ({ label: utm, count: Number(views) }));
			const word = param.replace(/^utm_/, '');
			return { ...pie('', t('label.views'), plainRows(withShares(rows)), rows), name: word };
		}
		case 'EventProperties':
			return eventProperty(section, props);
		case 'Goal':
			return savedStep(section, 'goals', String(props.reportId ?? ''), preview);
		case 'Funnel':
			return savedStep(section, 'funnels', String(props.reportId ?? ''), preview);
		case 'WorldMap':
			return {
				...NO_TILE,
				kind: 'world',
				world: worldOf(await section.get(metricsRoute, { ...asked, type: 'country' })),
			};
		case 'WeeklyTraffic':
			return { ...NO_TILE, kind: 'week', week: weekOf(await section.get(weeklyRoute, asked)) };
		case 'RevenueMetricsBar':
			return { ...NO_TILE, kind: 'metrics', metrics: await revenueMetrics(section, currency) };
		case 'RevenueChart':
			return { ...NO_TILE, kind: 'bars', chart: await revenueChart(section, currency) };
		case 'RevenueMetricsTable': {
			const metric = String(props.type || 'referrer');
			const { rows } = await revenueRows(section, metric, currency);
			if (!rows.length) return note('', t('message.no-data-available'));
			return { ...NO_TILE, kind: 'list', title: t(`label.${metric}`), text: t('label.revenue'), rows };
		}
		case 'RealtimeHeader':
			return {
				...NO_TILE,
				kind: 'metrics',
				metrics: (await loadRealtime(websiteId, domain, shareToken)).metrics,
			};
		case 'RealtimeChart':
			return { ...NO_TILE, kind: 'chart', chart: (await loadRealtime(websiteId, domain, shareToken)).chart };
		case 'RealtimeActiveUsers':
			return {
				...NO_TILE,
				kind: 'online',
				name: String((await section.get(activeRoute))?.visitors ?? 0),
				text: t('label.online'),
			};
		default:
			return note('', `Unknown component: ${type}`);
	}
}

/** A tile that fails leaves the others standing, as in the original. */
export async function safeTile(...args: Parameters<typeof tileOf>): Promise<TileView> {
	try {
		return await tileOf(...args);
	} catch (error) {
		if (!(error instanceof AskError)) console.error(error);
		return note('', t('message.error'));
	}
}
export const GONE: TileView = note('', 'Selected item is no longer available.');
