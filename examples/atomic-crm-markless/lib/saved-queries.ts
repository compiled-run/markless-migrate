// ra-core's saved queries (useSavedQueries.ts) for the deals board, kept where ra-core's store keeps them
// (`RaStoreCRM.deals.savedQueries`): a list's filters, sort and size under a name.
import type { ListParams } from './list-params.ts';

const KEY = 'RaStoreCRM.deals.savedQueries';
interface Saved {
	readonly label: string;
	readonly value: { readonly filter: Record<string, unknown>; readonly sort: { readonly field: string; readonly order: 'ASC' | 'DESC' }; readonly perPage: number; readonly displayedFilters: Record<string, boolean> };
}

/** Those that are whole; one saved without a name is not. */
function saved(): Saved[] {
	try {
		const kept = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Saved[];
		return kept.filter((q) => q.label && typeof q.label === 'string' && typeof q.value?.perPage === 'number' && typeof q.value.sort?.field === 'string' && typeof q.value.sort?.order === 'string' && typeof q.value.filter === 'object');
	} catch {
		return [];
	}
}
const keep = (queries: Saved[]) => localStorage.setItem(KEY, JSON.stringify(queries));

const valueOf = (p: ListParams): Saved['value'] => ({ filter: p.filter, sort: { field: p.sort, order: p.order }, perPage: p.perPage, displayedFilters: p.displayedFilters ?? {} });
/** The same whatever order its fields come in. */
const print = (value: unknown): string =>
	Array.isArray(value) ? `[${value.map(print).join()}]` : value && typeof value === 'object' ? `{${Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}:${print(v)}`).join()}}` : JSON.stringify(value);

/** What the filter menu offers below the filters: the queries, `mine` the one the list shows now, and whether anything is filtered. */
export function filterChoices(now: ListParams): { filtered: boolean; known: boolean; queries: { at: number; label: string; mine: boolean }[] } {
	const mine = print(valueOf(now));
	const queries = saved().map((q, at) => ({ at, label: q.label, mine: print(q.value) === mine }));
	return { filtered: Object.keys(now.filter).length > 0, known: queries.some((q) => q.mine), queries };
}
export function savedQuery(at: number, now: ListParams): ListParams {
	const value = saved()[at]?.value;
	return value ? { filter: value.filter, displayedFilters: value.displayedFilters, sort: value.sort.field, order: value.sort.order, perPage: value.perPage, page: 1 } : now;
}
export const saveQuery = (label: string, now: ListParams): void => keep([...saved(), { label, value: valueOf(now) }]);
export function removeQuery(now: ListParams): void {
	const mine = print(valueOf(now));
	const queries = saved();
	const at = queries.findIndex((q) => print(q.value) === mine);
	keep(queries.filter((_, i) => i !== at));
}
