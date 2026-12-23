// /websites/:websiteId/realtime: the last half hour, asked again every ten seconds.
import { startOfMinute, subMinutes } from 'date-fns';
import { GET as realtimeRoute } from '@/app/api/realtime/[websiteId]/route';
import { REALTIME_RANGE } from '@/lib/constants';
import { formatDate } from '@/lib/date';
import { percentFilter } from '@/lib/filters';
import { formatLongNumber } from '@/lib/format';
import { t } from '../../lib/i18n.ts';
import { ask } from '../ask.ts';
import { chartOf } from '../charts.ts';
import { datesOf } from '../dates.ts';
import type { MetricRow } from '../metric-rows.ts';
import { countryName, nameOf } from '../names.ts';
import { prefs } from '../prefs.ts';
import { metric, worldOf } from './overview.ts';

const ACTIVE = 5 * 60_000;

/** A piece of a line of the log: words, bold words, or a link to the page. */
export type Piece = { readonly key: number; readonly text: string; readonly look: '' | 'bold'; readonly href: string };
export type LogRow = {
	readonly key: string;
	readonly kind: 'pageview' | 'session' | 'event';
	readonly session: string;
	readonly active: boolean;
	readonly time: string;
	readonly pieces: readonly Piece[];
	readonly find: string;
};

/** A message with <b> and <a> in it as pieces; what a visitor's browser sent stays text. */
function pieces(key: string, values: Record<string, string>, href: string): Piece[] {
	const words = t(key, Object.fromEntries(Object.keys(values).map((name) => [name, `\uE000${name}\uE000`])));
	const fill = (text: string) => text.replace(/\uE000(\w+)\uE000/g, (_, name: string) => values[name] ?? '');
	return words
		.split(/(<[ab]>.*?<\/[ab]>)/)
		.filter(Boolean)
		.map((part, key) => {
			const [, tag, inside] = /^<([ab])>(.*)<\/[ab]>$/.exec(part) ?? [];
			return { key, text: fill(inside ?? part), look: tag ? 'bold' : '', href: tag === 'a' ? href : '' };
		});
}

const list = (
	counts: Record<string, number>,
	row: (value: string) => Partial<MetricRow>,
	limit?: number,
): MetricRow[] => {
	const sorted = Object.entries(counts)
		.sort(([, a], [, b]) => b - a)
		.slice(0, limit);
	return percentFilter(sorted.map(([x, y]) => ({ x, y })) as any[]).map(({ x, y, z }: any) => ({
		key: x,
		text: x,
		href: '',
		icon: '',
		glyph: '',
		look: '',
		external: '',
		count: y,
		shown: formatLongNumber(y),
		percent: z,
		...row(x),
	}));
};

export async function loadRealtime(websiteId: string, domain: string, shareToken?: string) {
	const data = await ask(realtimeRoute, { websiteId }, {}, shareToken);
	const dates = datesOf({});
	const { locale } = prefs();
	const endDate = startOfMinute(dates.now);
	const minutes = { ...dates, unit: 'minute', endDate, startDate: subMinutes(endDate, REALTIME_RANGE) };
	const inZone = (rows: { x: string; y: number }[]) =>
		rows.map(({ x, y }) => ({ x: formatDate(dates.fromUtc(new Date(x)), "yyyy-MM-dd'T'HH:mm:ss"), y }));
	const { totals, series, countries, urls, referrers, events, timestamp } = data;
	const seen = new Map<string, number>();
	const last = new Map<string, number>();
	for (const { sessionId, createdAt } of events)
		last.set(sessionId, Math.max(last.get(sessionId) ?? 0, +new Date(createdAt)));
	const place = (path: string) => (path.startsWith('/') ? `//${domain}${path}` : `//${path}`);
	const words = (key: string) => t(`label.${key}`);
	const byCountry = list(countries, (code) => ({
		text: countryName(code),
		icon: `/images/country/${code.toLowerCase()}.png`,
	}));
	return {
		metrics: (['views', 'visitors', 'events', 'countries'] as const).map((key) =>
			metric(key, words(key), totals[key], 0, 'number', false),
		),
		chart: chartOf({ pageviews: inZone(series.views), sessions: inZone(series.visitors) }, minutes),
		log: events.map((event: any): LogRow => {
			const {
				__type: kind,
				sessionId,
				createdAt,
				eventName,
				urlPath,
				browser,
				os,
				country,
				device,
				hostname,
			} = event;
			const id = `${kind} ${sessionId} ${createdAt} ${urlPath}`;
			seen.set(id, (seen.get(id) ?? 0) + 1);
			const href = `//${hostname}${urlPath}`;
			const named = {
				browser: nameOf(browser, 'browser'),
				country: nameOf(country, 'country'),
				device: nameOf(device, 'device'),
			};
			return {
				key: `${id} ${seen.get(id)}`,
				kind,
				session: sessionId,
				active: timestamp - last.get(sessionId)! <= ACTIVE,
				time: formatDate(dates.fromUtc(new Date(createdAt)), 'pp', locale),
				pieces:
					kind === 'pageview'
						? [{ key: 0, text: urlPath, look: 'bold', href }]
						: kind === 'event'
							? pieces('message.event-log', { event: eventName || words('unknown'), url: urlPath }, href)
							: pieces('message.visitor-log', { ...named, os: nameOf(os, 'os') }, ''),
				find: [eventName, urlPath, os, named.browser, named.country, named.device]
					.filter(Boolean)
					.join('')
					.toLowerCase(),
			};
		}),
		pages: list(urls, (path) => ({ external: place(path) }), 15),
		referrers: list(referrers, (domain) => ({ external: place(domain) }), 15),
		countries: byCountry,
		world: worldOf(
			Object.entries(countries)
				.sort(([, a]: any, [, b]: any) => b - a)
				.map(([x, y]) => ({ x, y })),
		),
	};
}
export type RealtimeView = Awaited<ReturnType<typeof loadRealtime>>;
