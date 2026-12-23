// /websites/:websiteId/compare: the range against the one before it, as numbers, as a chart, and value by value.
import { GET as metricsRoute } from '@/app/api/websites/[websiteId]/metrics/route';
import { GET as pageviewsRoute } from '@/app/api/websites/[websiteId]/pageviews/route';
import { GET as statsRoute } from '@/app/api/websites/[websiteId]/stats/route';
import { formatNumber } from '@/lib/format';
import { t } from '../../lib/i18n.ts';
import { chartOf } from '../charts.ts';
import { spanText } from '../dates.ts';
import { metricRows } from '../metric-rows.ts';
import { prefs } from '../prefs.ts';
import { sectionOf } from '../section.ts';
import { loadControls, loadHeader, metricsOf } from './overview.ts';

/** What can be compared, with its words. */
const KINDS = {
	path: 'path',
	channel: 'channels',
	referrer: 'referrers',
	browser: 'browsers',
	os: 'os',
	device: 'devices',
	country: 'countries',
	region: 'regions',
	city: 'cities',
	language: 'languages',
	screen: 'screens',
	event: 'events',
	utmSource: 'utm-source',
	utmMedium: 'utm-medium',
	utmCampaign: 'utm-campaign',
	utmContent: 'utm-content',
	utmTerm: 'utm-term',
	hostname: 'hostname',
	distinctId: 'distinct-id',
	tag: 'tags',
};
const MOST = 20;

export async function loadCompare(
	websiteId: string,
	home: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const section = sectionOf(websiteId, `${home}/compare`, search, shareToken);
	const { dates, asked, query } = section;
	const { compare, toUtc } = dates;
	const kind = query.view ?? 'path';
	const values = (more: Record<string, unknown> = {}) =>
		section.get(metricsRoute, { ...asked, search: undefined, type: kind, limit: MOST, ...more });
	const [header, controls, stats, views, now, before] = await Promise.all([
		loadHeader(websiteId, home, shareToken),
		loadControls(websiteId, query, dates, { canFilter, shareToken }),
		section.get(statsRoute, { ...asked, search: undefined, compare }),
		section.get(pageviewsRoute, { ...asked, search: undefined, compare }),
		values(),
		values({ startAt: +toUtc(dates.compareStart), endAt: +toUtc(dates.compareEnd) }),
	]);
	const { locale } = prefs();
	return {
		header,
		controls,
		metrics: metricsOf(stats, dates),
		chart: { ...chartOf(views, dates), opens: [] },
		kind,
		kinds: Object.entries(KINDS).map(([value, word]) => ({ value, label: t(`label.${word}`) })),
		before: {
			span: spanText(dates.compareStart, dates.compareEnd, locale),
			rows: metricRows(kind, before, section),
		},
		now: {
			span: spanText(dates.startDate, dates.endDate, locale),
			rows: metricRows(kind, now, section).map((row, i) => ({ ...row, change: changeOf(now[i], before) })),
		},
	};
}
export type CompareView = Awaited<ReturnType<typeof loadCompare>>;

/** How a value changed; nothing for one the range before did not have. */
function changeOf({ x, y }: { x: string; y: number }, before: readonly { x: string; y: number }[]) {
	const old = Number(before.find((row) => row.x === x)?.y);
	const change = Number(y) - old;
	const percent = Math.abs((change / old) * 100);
	return Number.isNaN(percent)
		? undefined
		: {
				text: `${formatNumber(percent)}%`,
				look: change >= 0 ? ('good' as const) : ('bad' as const),
				way: change > 0 ? ('up' as const) : change < 0 ? ('down' as const) : ('' as const),
			};
}
