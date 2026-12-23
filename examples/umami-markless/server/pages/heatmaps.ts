// /websites/:websiteId/heatmaps: where visitors pressed on a page, or how far down they came, over a look at the page.
// Everything is laid out here, for every width visitors had: choosing another width asks for nothing.
import { GET as heatmapsRoute } from '@/app/api/websites/[websiteId]/heatmaps/route';
import type { HeatmapPoint, HeatmapResult, HeatmapSnapshot } from '@/queries/sql';
import { formatLongNumber } from '@/lib/format';
import { sectionOf, type Section } from '../section.ts';
import { loadControls } from './overview.ts';

export type HeatPage = {
	readonly path: string;
	readonly visitors: string;
	readonly title: string;
};
export type HeatPages = { readonly mode: string; readonly pages: readonly HeatPage[] };
export type Spot = { readonly key: string; readonly style: string; readonly title: string; readonly text: string };
/** The page as those with one width of window saw it. */
export type Sheet = {
	readonly width: number;
	readonly height: number;
	readonly count: string;
	readonly summary: string;
	readonly title: string;
	readonly dots: readonly Spot[];
	readonly bands: readonly Spot[];
};
export type HeatView = {
	readonly of: string;
	/** The width most visitors had; 0 when nothing is known of the page. */ readonly width: number;
	readonly sheets: readonly Sheet[];
	readonly look: { readonly url: string; readonly height: number } | null;
};

const WIDTHS = [320, 375, 425, 768, 1024, 1440, 1920] as const;
const BAND = 10;
type Metric = { pageW: number; pageH: number; viewportW: number; viewportH: number; count: number };
type Bucket = {
	width: number;
	viewportH: number;
	pageW: number;
	pageH: number;
	count: number;
	least: number;
	most: number;
};

const widthOf = (viewport: number) =>
	WIDTHS.reduce(
		(best: number, width) => (Math.abs(viewport - width) < Math.abs(viewport - best) ? width : best),
		WIDTHS[0],
	);

/** Pages are as large as the largest seen, or (`usual`) as large as they were on average. */
function bucketsOf(metrics: readonly Metric[], usual: boolean): Bucket[] {
	const found = new Map<number, Metric[]>();
	for (const metric of metrics) {
		const width = widthOf(metric.viewportW);
		const scale = width / Math.max(1, metric.viewportW);
		const viewportH = metric.viewportH * scale;
		const scaled = {
			pageW: Math.max(width, metric.pageW * scale),
			pageH: Math.max(viewportH, metric.pageH * scale),
			viewportW: metric.viewportW,
			viewportH,
			count: metric.count,
		};
		found.set(width, [...(found.get(width) ?? []), scaled]);
	}
	return WIDTHS.flatMap((width) => {
		const rows = found.get(width);
		if (!rows) return [];
		const count = rows.reduce((sum, row) => sum + row.count, 0);
		const mean = (pick: (row: Metric) => number) =>
			rows.reduce((sum, row) => sum + pick(row) * row.count, 0) / Math.max(1, count);
		const size = (pick: (row: Metric) => number) => Math.round(usual ? mean(pick) : Math.max(...rows.map(pick)));
		return {
			width,
			viewportH: Math.max(1, Math.round(mean((row) => row.viewportH))),
			pageW: Math.max(
				width,
				size((row) => row.pageW),
			),
			pageH: Math.max(
				640,
				size((row) => row.pageH),
			),
			count,
			least: Math.min(...rows.map((row) => row.viewportW)),
			most: Math.max(...rows.map((row) => row.viewportW)),
		};
	});
}

/** A page of about one window is shown in the visitor's window, so that what fills it does so here. */
const heightOf = ({ pageH, viewportH }: HeatmapSnapshot) => (pageH <= viewportH * 1.25 ? viewportH : pageH);
const recordedAt = ({ least, most }: Bucket) =>
	least === most ? `Recorded at ${least}px wide` : `Grouped recorded widths from ${least}px to ${most}px`;

function clickSheet(bucket: Bucket, points: readonly HeatmapPoint[], lookHeight: number): Sheet {
	const spots = new Map<string, { x: number; y: number; count: number }>();
	for (const point of points) {
		if (widthOf(point.viewportW) !== bucket.width) continue;
		const scale = bucket.width / Math.max(1, point.viewportW);
		const x = Math.round(point.pageX * scale);
		const y = Math.round(point.pageY * scale);
		const spot = spots.get(`${x}:${y}`);
		if (spot) spot.count += point.count;
		else spots.set(`${x}:${y}`, { x, y, count: point.count });
	}
	const all = [...spots.entries()];
	const most = all.reduce((top, [, { count }]) => Math.max(top, count), 1);
	return {
		width: bucket.width,
		height: Math.max(lookHeight || bucket.pageH, 640),
		count: formatLongNumber(bucket.count),
		summary: `${all.length} positions - ${formatLongNumber(all.reduce((sum, [, { count }]) => sum + count, 0))} clicks`,
		title: recordedAt(bucket),
		dots: all.map(([key, { x, y, count }]) => {
			const share = Math.min(1, count / most);
			const size = 24 + share * 36;
			// Not held inside the height: what was pressed below the page's end is cut off instead of heaping up there
			const left = Math.max(0, Math.min(bucket.width, x));
			return {
				key,
				style: `left:${left}px;top:${Math.max(0, y)}px;width:${size}px;height:${size}px;opacity:${0.25 + share * 0.55}`,
				title: `${count} click${count === 1 ? '' : 's'}`,
				text: '',
			};
		}),
		bands: [],
	};
}

function scrollSheet(bucket: Bucket, scroll: HeatmapResult['scroll'], lookHeight: number): Sheet {
	const left = new Map<number, number>();
	for (const { viewportW, depth, sessions } of scroll.buckets)
		if (widthOf(viewportW) === bucket.width) left.set(depth, (left.get(depth) ?? 0) + sessions);
	const bands: Spot[] = [];
	let reached = bucket.count;
	for (let depth = 0; depth < 100 && reached > 0; depth += BAND) {
		reached = Math.max(0, reached - (left.get(depth) ?? 0));
		const share = reached / bucket.count;
		const to = depth + BAND;
		const paint = share > 0 ? `hsla(${Math.round(60 - share * 60)}, 90%, 55%, ${0.12 + share * 0.45})` : 'none';
		bands.push({
			key: String(depth),
			style: `top:${depth}%;height:${BAND}%;background:${paint}`,
			title: `${to}% depth - ${formatLongNumber(reached)} sessions reached`,
			text: `${to}% depth - ${Math.round(share * 100)}% reached`,
		});
	}
	return {
		width: bucket.width,
		height: Math.max(lookHeight || bucket.pageH, 640),
		count: formatLongNumber(bucket.count),
		summary: `${formatLongNumber(bucket.count)} sessions - page ${bucket.pageW}x${bucket.pageH} - viewport ${bucket.width}x${bucket.viewportH}`,
		title: recordedAt(bucket),
		dots: [],
		bands,
	};
}

export async function heatPages(section: Section, mode: string): Promise<HeatPages> {
	const { pages } = await section.get<HeatmapResult>(heatmapsRoute, { ...section.asked, mode });
	const kind = mode === 'scroll' ? 'scroll events' : 'clicks';
	return {
		mode,
		pages: pages.map(({ urlPath, sessions, count }) => ({
			path: urlPath,
			visitors: formatLongNumber(sessions),
			title: `${formatLongNumber(sessions)} visitors - ${formatLongNumber(count)} ${kind}`,
		})),
	};
}

export async function heatmapOf(section: Section, mode: string, path: string): Promise<HeatView> {
	const answer = await section.get<HeatmapResult>(heatmapsRoute, { ...section.asked, mode, urlPath: path });
	const { points, scroll, snapshot } = answer;
	const high = snapshot ? heightOf(snapshot) : 0;
	const scrolled = scroll.buckets.map((bucket) => ({ ...bucket, count: bucket.sessions }));
	const buckets = bucketsOf(mode === 'scroll' ? scrolled : points, mode === 'scroll').filter(
		({ count }) => count > 0,
	);
	return {
		of: `${mode} ${path}`,
		width: buckets.reduce((best, bucket) => (bucket.count > best.count ? bucket : best), { width: 0, count: 0 })
			.width,
		sheets: buckets.map((bucket) =>
			mode === 'scroll' ? scrollSheet(bucket, scroll, high) : clickSheet(bucket, points, high),
		),
		look: snapshot ? { url: snapshot.url, height: high } : null,
	};
}

export async function loadHeatmaps(websiteId: string, home: string, search: string) {
	const section = sectionOf(websiteId, `${home}/heatmaps`, search);
	const [controls, part] = await Promise.all([
		loadControls(websiteId, section.query, section.dates),
		heatPages(section, 'click'),
	]);
	return { site: { id: websiteId, href: home }, controls, part };
}
export type HeatmapsView = Awaited<ReturnType<typeof loadHeatmaps>>;
