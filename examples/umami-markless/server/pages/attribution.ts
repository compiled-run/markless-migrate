// /websites/:websiteId/attribution: what brought the visitors who reached a page or an event.
import { GET as attributionRoute } from '@/app/api/websites/[websiteId]/attribution/route';
import { percentFilter } from '@/lib/filters';
import { t } from '../../lib/i18n.ts';
import type { MetricRow } from '../metric-rows.ts';
import { sectionOf, type Section } from '../section.ts';
import { plainRows } from '../slices.ts';
import { loadControls, loadHeader, metric, type Metric } from './overview.ts';

type Panel = { readonly key: string; readonly title: string; readonly rows: readonly MetricRow[] };
export type AttributionPart = {
	readonly metrics: readonly Metric[];
	readonly sources: readonly Panel[];
	readonly utm: readonly Panel[];
};

const words = (key: string) => t(`label.${key}`);

export async function attributionPart(
	section: Section,
	{ model = 'first-click', type = 'path', step = '' }: { model?: string; type?: string; step?: string },
): Promise<AttributionPart> {
	const data = await section.get(attributionRoute, { ...section.asked, model, type, step });
	const { visitors, visits, pageviews } = data.total ?? {};
	const panel = (key: string, title: string): Panel => {
		const shares = percentFilter((data[key] ?? []).map(({ name, value }: any) => ({ x: name, y: Number(value) })));
		return {
			key,
			title: words(title),
			rows: plainRows(shares.map(({ x, y, z }: any) => ({ label: x, count: y, percent: z }))),
		};
	};
	return {
		metrics: [
			metric('visitors', words('visitors'), visitors, 0, 'number', false),
			metric('visits', words('visits'), visits, 0, 'number', false),
			metric('views', words('views'), pageviews, 0, 'number', false),
		],
		sources: [panel('referrer', 'referrer'), panel('paidAds', 'paid-ads')],
		utm: [
			panel('utm_source', 'sources'),
			panel('utm_medium', 'medium'),
			panel('utm_campaign', 'campaigns'),
			panel('utm_content', 'content'),
			panel('utm_term', 'terms'),
		],
	};
}

export async function loadAttribution(
	websiteId: string,
	home: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const section = sectionOf(websiteId, `${home}/attribution`, search, shareToken);
	const [header, controls] = await Promise.all([
		loadHeader(websiteId, home, shareToken),
		loadControls(websiteId, section.query, section.dates, { canFilter, shareToken }),
	]);
	return { header, controls };
}
export type AttributionView = Awaited<ReturnType<typeof loadAttribution>>;
