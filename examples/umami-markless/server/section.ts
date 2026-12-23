// What a page about one site knows when it asks: where it is, its range and filters, and for whom it asks.
import { ask, askMaybe } from './ask.ts';
import { datesOf, type Dates } from './dates.ts';
import { filterQuery } from './filters.ts';
import { queryOf, type ListQuery } from './lists.ts';

type Handler = Parameters<typeof ask>[0];

export type Section = {
	readonly websiteId: string;
	/** The page's own address, which its links narrow. */
	readonly path: string;
	readonly query: ListQuery;
	readonly dates: Dates;
	readonly shareToken?: string;
	/** The range and the filters, as every number of the page is asked with them. */
	readonly asked: Record<string, unknown>;
	/** Those with the page of a list. */
	readonly paged: Record<string, unknown>;
	readonly get: <T = any>(
		handler: Handler,
		query?: Record<string, unknown>,
		params?: Record<string, string>,
	) => Promise<T>;
	readonly maybe: <T = any>(
		handler: Handler,
		query?: Record<string, unknown>,
		params?: Record<string, string>,
	) => Promise<T | undefined>;
};

export function sectionOf(websiteId: string, path: string, search: string, shareToken?: string): Section {
	const query = queryOf(search);
	const dates = datesOf(query);
	const asked = { ...dates.asked, ...filterQuery(query, { events: path.endsWith('/events') }) };
	const { page, pageSize, orderBy, sortDescending } = query;
	return {
		websiteId,
		path,
		query,
		dates,
		shareToken,
		asked,
		paged: { ...asked, page, pageSize, orderBy, sortDescending, maxResults: MOST_ROWS },
		get: (handler, more = {}, params = {}) => ask(handler, { websiteId, ...params }, more, shareToken),
		maybe: (handler, more = {}, params = {}) => askMaybe(handler, { websiteId, ...params }, more, shareToken),
	};
}
/** A list counts no further than this (the original's MAX_PAGING_RESULTS). */
const MOST_ROWS = 10_000;
