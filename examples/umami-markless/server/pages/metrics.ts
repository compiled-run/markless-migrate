// One list of a page about a site, asked for by the page itself: another tab (ten rows), or all values with every number.
import { GET as metricsRoute } from '@/app/api/websites/[websiteId]/metrics/route';
import { GET as expandedRoute } from '@/app/api/websites/[websiteId]/metrics/expanded/route';
import { SESSION_COLUMNS } from '@/lib/constants';
import { formatShortTime } from '@/lib/format';
import { ask } from '../ask.ts';
import { datesOf } from '../dates.ts';
import { filterQuery } from '../filters.ts';
import { queryOf } from '../lists.ts';
import { type MetricRow, metricLabel, metricRows } from '../metric-rows.ts';

export type FullRow = Omit<MetricRow, 'count' | 'shown' | 'percent'> & { readonly cells: readonly string[] };
export type MetricsAnswer = {
	readonly type: string;
	readonly rows: readonly MetricRow[];
	readonly full: readonly FullRow[];
	readonly sheet: readonly (readonly (string | number)[])[];
};

export async function loadMetrics(params: URLSearchParams, shareToken?: string): Promise<MetricsAnswer> {
	const [websiteId = '', type = '', path = '', find] = ['website', 'type', 'path', 'find'].map(
		(key) => params.get(key) ?? undefined,
	);
	const query = queryOf(params.get('query') ?? '');
	const asked = {
		...datesOf(query).asked,
		...filterQuery(query, { events: path.endsWith('/events') }),
		search: find,
		type,
	};
	const place = { path, query };
	if (!params.has('full'))
		return {
			type,
			rows: metricRows(type, await ask(metricsRoute, { websiteId }, { ...asked, limit: 10 }, shareToken), place),
			full: [],
			sheet: [],
		};
	const data = await ask(expandedRoute, { websiteId }, asked, shareToken);
	const session = SESSION_COLUMNS.includes(type);
	const full = data.map(
		({ name, country, domain, visitors, visits, pageviews, bounces, totaltime }: any): FullRow => {
			const time = totaltime / visits;
			return {
				...metricLabel(type, name, { country, domain }, place),
				cells: [visitors, visits, pageviews]
					.map(String)
					.concat(
						session
							? [
									`${Math.round((Math.min(visits, bounces) / visits) * 100)}%`,
									`${time < 0 ? '-' : ''}${formatShortTime(Math.abs(~~time), ['m', 's'], ' ')}`.trim(),
								]
							: [],
					),
			};
		},
	);
	const columns = data.length ? Object.keys(data[0]) : [];
	return {
		type,
		rows: [],
		full,
		sheet: data.length ? [columns, ...data.map((row: any) => columns.map((column) => row[column] ?? ''))] : [],
	};
}
