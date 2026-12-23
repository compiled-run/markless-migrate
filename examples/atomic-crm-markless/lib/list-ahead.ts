// A list's rows by themselves (lib/only-rows.ts): a search, a filter, a sort or another page shows them as soon as they
// are there, in place of the old ones, which stay until then; the page of the new address follows and brings its handlers.
// While one types they are asked for before the search itself is due.
import { withoutMarks } from './drawn.ts';
import { paramsSearch, readParams } from './list-params.ts';
import { regions, rowsHeader } from './only-rows.ts';

/** As the lists' own (CONTACT_DEFAULTS and the like): what their bare addresses stand for. */
const LISTS: Record<string, { sort: string; order: 'ASC' | 'DESC'; perPage: number }> = {
	'/contacts': { sort: 'last_seen', order: 'DESC', perPage: 25 },
	'/companies': { sort: 'name', order: 'ASC', perPage: 25 },
	'/deals': { sort: 'index', order: 'DESC', perPage: 100 },
	'/sales': { sort: 'first_name', order: 'ASC', perPage: 10 },
};
const FRESH = 30_000;
interface Rows {
	readonly at: number;
	readonly parts: Promise<(HTMLElement | null)[] | undefined>;
}
const asked = new Map<string, Rows>();
let latest = '';
let typing: ReturnType<typeof setTimeout> | undefined;
let listening = false;

/** Rows of a table stand only in one. */
const asDocument = (html: string) => (html.startsWith('<tbody') ? html.replace('<tbody', '<table><tbody').replace('</tbody>', '</tbody></table>') : html);

function rowsOf(path: string, search: string): Rows['parts'] {
	const address = path + search;
	const known = asked.get(address);
	if (known && Date.now() - known.at < FRESH) return known.parts;
	const parts = (async () => {
		const response = await fetch(`/_markless/fragment${address}`, { credentials: 'same-origin', priority: 'high', headers: { [rowsHeader()]: '1' } });
		if (!response.ok || response.redirected) return;
		const page = new DOMParser().parseFromString(asDocument(await response.text()), 'text/html');
		return regions().map((region) => {
			const part = page.querySelector(`[${region}]`);
			return part && withoutMarks(part);
		});
	})().catch(() => undefined);
	asked.set(address, { at: Date.now(), parts });
	if (asked.size > 20) asked.delete(asked.keys().next().value!);
	// Nothing from before a write is shown after it.
	if (!listening) addEventListener('atomicwrote', () => asked.clear());
	listening = true;
	return parts;
}

/** The list goes to another address: its rows there, unless its page comes first or another was asked for meanwhile. */
export function showRows(path: string, search: string): void {
	clearTimeout(typing);
	latest = path + search;
	if (!LISTS[path] || location.pathname !== path || matchMedia('(max-width: 767px)').matches) return;
	const mine = latest;
	const were = regions().map((region) => document.querySelector(`[${region}]`));
	void rowsOf(path, search).then((parts) => {
		if (!parts || latest !== mine || location.pathname !== path || location.search === search) return;
		parts.forEach((part, i) => {
			const here = document.querySelector(`[${regions()[i]}]`);
			// A list or menu open in it stays (lib/popups.ts): the page itself brings those rows.
			if (part && here && here === were[i] && !here.querySelector('[data-popup-open]')) here.replaceChildren(...(part.cloneNode(true) as HTMLElement).childNodes);
		});
	});
}

/** Typed into a list's search field: most likely the search that comes. */
export function typedAhead(text: string): void {
	clearTimeout(typing);
	const path = location.pathname;
	if (!LISTS[path]) return;
	typing = setTimeout(() => {
		const p = readParams(location.search, LISTS[path]!);
		const { q: _q, ...rest } = p.filter;
		// `q` where it was, as the list's own search leaves it.
		void rowsOf(path, paramsSearch({ ...p, filter: text ? { ...p.filter, q: text } : rest, page: 1 }));
	}, 180);
}
