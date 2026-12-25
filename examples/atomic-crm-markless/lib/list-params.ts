// ra-core's list parameters, kept in the address as ra-core keeps them (`?filter={...}&order=DESC&page=1&perPage=25&sort=last_seen`).
// A change navigates to the new address, so the server loads and draws the list for it.
import { holdPopups } from './popups.ts';
import { navigate } from '@markless/router';
import { holdFocus, holdTyped } from './focus.ts';
import { rememberList } from './list-memory.ts';
import { loading, rowsThere } from './loading.ts';

export interface ListParams {
	readonly filter: Record<string, unknown>;
	/** ra-core's `displayedFilters`: the filter fields shown in the bar (only in the address while any is). */
	readonly displayedFilters?: Record<string, boolean>;
	readonly sort: string;
	readonly order: 'ASC' | 'DESC';
	readonly page: number;
	readonly perPage: number;
}

/** What the lists' bare addresses stand for. */
export const LIST_DEFAULTS: Record<string, { readonly sort: string; readonly order: 'ASC' | 'DESC'; readonly perPage: number }> = {
	'/contacts': { sort: 'last_seen', order: 'DESC', perPage: 25 },
	'/companies': { sort: 'name', order: 'ASC', perPage: 25 },
	'/deals': { sort: 'index', order: 'DESC', perPage: 100 },
	'/sales': { sort: 'first_name', order: 'ASC', perPage: 10 },
};

export function readParams(search: string, defaults: { sort: string; order: 'ASC' | 'DESC'; perPage: number }): ListParams {
	const q = new URLSearchParams(search);
	let filter: Record<string, unknown> = {};
	try {
		filter = q.get('filter') ? JSON.parse(q.get('filter')!) : {};
	} catch {
		filter = {};
	}
	let displayedFilters: Record<string, boolean> | undefined;
	try {
		displayedFilters = q.get('displayedFilters') ? JSON.parse(q.get('displayedFilters')!) : undefined;
	} catch {
		displayedFilters = undefined;
	}
	return {
		filter,
		displayedFilters,
		sort: q.get('sort') ?? defaults.sort,
		order: (q.get('order') as 'ASC' | 'DESC' | null) ?? defaults.order,
		page: Math.max(1, Number(q.get('page') ?? 1) || 1),
		perPage: Number(q.get('perPage') ?? defaults.perPage) || defaults.perPage,
	};
}

/** query-string's stringify of ra-core's params: keys sorted, filter as JSON. */
export function paramsSearch(p: ListParams): string {
	const q = new URLSearchParams();
	if (p.displayedFilters) q.set('displayedFilters', JSON.stringify(p.displayedFilters));
	q.set('filter', JSON.stringify(p.filter));
	q.set('order', p.order);
	q.set('page', String(p.page));
	q.set('perPage', String(p.perPage));
	q.set('sort', p.sort);
	// query-string encodes a space as %20.
	return `?${q.toString().replaceAll('+', '%20')}`;
}

/** The list on its way: until its page is there, the address and the page still say the one before. */
let going: { readonly path: string; readonly search: string } | undefined;
/** The parameters a press starts from: of the list last asked for, as ra-core's are, so that two quick presses both count. */
export const searchNow = (): string => (going?.path === location.pathname ? going.search : location.search);

export function goTo(path: string, p: ListParams): Promise<void> {
	const search = paramsSearch(p);
	const mine = (going = { path, search });
	rememberList(path, search);
	// The page number pressed keeps the focus: drawn again, the numbers stand in other places.
	const pressed = document.activeElement?.closest('[data-pagination] a')?.textContent?.trim();
	const refocus = holdFocus();
	const retype = holdTyped();
	const reopen = holdPopups();
	const shown = navigate(`${path}${search}`, { scroll: false }).finally(() => {
		if (going === mine) going = undefined;
	});
	void shown.then(() => (retype(), reopen(), refocus()));
	return loading(shown.then(rowsThere)).then(() => {
		// Unless something else was chosen meanwhile.
		if (pressed && going === undefined && (document.activeElement === document.body || document.activeElement?.closest('[data-pagination]'))) [...document.querySelectorAll<HTMLElement>('[data-pagination] a')].find((a) => a.textContent?.trim() === pressed)?.focus({ preventScroll: true });
	});
}

/** ra-core's ToggleFilterButton: whether `value` is set in `filter`, and the filter with it toggled. */
export function isSelected(value: Record<string, unknown>, filter: Record<string, unknown>): boolean {
	return Object.entries(value).every(([k, v]) => v === undefined || JSON.stringify(filter[k]) === JSON.stringify(v));
}
export function toggled(value: Record<string, unknown>, filter: Record<string, unknown>): Record<string, unknown> {
	if (isSelected(value, filter)) {
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(filter)) if (!(k in value)) out[k] = v;
		return out;
	}
	const out: Record<string, unknown> = { ...filter };
	for (const [k, v] of Object.entries(value)) {
		if (v === undefined) delete out[k];
		else out[k] = v;
	}
	return out;
}

/** ra-core's pagination: the page numbers and ellipses ListPagination shows (boundary 1, siblings 1). */
export function pageItems(page: number, total: number, perPage: number): { key: string; kind: 'page' | 'ellipsis'; n: number }[] {
	const count = total ? Math.ceil(total / perPage) : 1;
	const range = (a: number, b: number) => (b < a ? [] : Array.from({ length: b - a + 1 }, (_, i) => a + i));
	const start = range(1, Math.min(1, count));
	const end = range(Math.max(count - 1 + 1, 2), count);
	const siblingsStart = Math.max(Math.min(page - 1, count - 1 - 2 - 1), 3);
	const siblingsEnd = Math.min(Math.max(page + 1, 1 + 2 + 2), count - 1 - 1);
	const out: { key: string; kind: 'page' | 'ellipsis'; n: number }[] = start.map((n) => ({ key: `p${n}`, kind: 'page', n }));
	if (siblingsStart > 1 + 2) out.push({ key: 'e1', kind: 'ellipsis', n: 0 });
	else if (1 + 1 < count - 1) out.push({ key: 'p2', kind: 'page', n: 2 });
	for (const n of range(siblingsStart, siblingsEnd)) out.push({ key: `p${n}`, kind: 'page', n });
	if (siblingsEnd < count - 1 - 1) out.push({ key: 'e2', kind: 'ellipsis', n: 0 });
	else if (count - 1 > 1) out.push({ key: `q${count - 1}`, kind: 'page', n: count - 1 });
	for (const n of end) out.push({ key: `r${n}`, kind: 'page', n });
	return out;
}

/** What <Pagination> shows for a list page. */
export function pageInfo(params: ListParams, total: number) {
	const start = (params.page - 1) * params.perPage + 1;
	const end = Math.min(params.page * params.perPage, total);
	return {
		range: `${start}-${end} of ${total}`,
		total,
		pages: pageItems(params.page, total, params.perPage).map((p) => ({ ...p, active: p.n === params.page })),
		hasPrev: params.page > 1,
		hasNext: params.page * params.perPage < total,
		page: params.page,
		perPage: params.perPage,
	};
}
