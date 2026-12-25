// A list's rows by themselves (lib/only-rows.ts): a search, a filter, a sort or another page shows them as soon as they
// are there, in place of the old ones, which stay until then; the page of the new address follows and brings its handlers.
// While one types they are asked for before the search itself is due.
import { withoutMarks } from './drawn.ts';
import { loading } from './loading.ts';
import { LIST_DEFAULTS, paramsSearch, readParams } from './list-params.ts';
import { regions, rowsHeader } from './only-rows.ts';

const FRESH = 30_000;
interface Rows {
	readonly at: number;
	readonly parts: Promise<(HTMLElement | null)[] | undefined>;
}
const asked = new Map<string, Rows>();
let latest = '';
let typing: ReturnType<typeof setTimeout> | undefined;
let listening = false;

/** Text of its own, without its elements'. */
const ownText = (el: Element) => [...el.childNodes].map((node) => (node.nodeType === Node.TEXT_NODE ? node.nodeValue : '')).join('');
/** Makes `here` say what `next` says. An element whose own text differs is put in anew: what a number does when pressed goes with it. */
function become(here: Element, next: Element): void {
	if (here.localName !== next.localName || ownText(here) !== ownText(next)) return here.replaceWith(next);
	const [were, come] = [[...here.children], [...next.children]];
	for (const { name, value } of next.attributes) if (here.getAttribute(name) !== value) here.setAttribute(name, value);
	for (const { name } of [...here.attributes]) if (!next.hasAttribute(name) && !/^(m:|data-markless)/.test(name)) here.removeAttribute(name);
	come.forEach((el, i) => (were[i] ? become(were[i], el) : here.append(el)));
	for (const el of were.slice(come.length)) el.remove();
}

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
	if (!LIST_DEFAULTS[path] || location.pathname !== path || matchMedia('(max-width: 767px)').matches) return;
	const mine = latest;
	const were = regions().map((region) => document.querySelector(`[${region}]`));
	// The header's sign turns until they are there: a page that stays shows its new address long before its rows.
	void loading(rowsOf(path, search)).then((parts) => {
		if (!parts || latest !== mine || location.pathname !== path || location.search === search) return;
		parts.forEach((part, i) => {
			const here = document.querySelector(`[${regions()[i]}]`);
			// A list or menu open in it stays (lib/popups.ts): the page itself brings those rows.
			if (!part || !here || here !== were[i] || here.querySelector('[data-popup-open]')) return;
			const next = part.cloneNode(true) as HTMLElement;
			// Of the pager only what differs changes, as in the original: its select and the numbers that stay are the same elements.
			if (here.matches('[data-pagination]')) become(here, next);
			else here.replaceChildren(...next.childNodes);
		});
	});
}

/** Typed into a list's search field: most likely the search that comes. */
export function typedAhead(text: string): void {
	clearTimeout(typing);
	const path = location.pathname;
	if (!LIST_DEFAULTS[path]) return;
	typing = setTimeout(() => {
		const p = readParams(location.search, LIST_DEFAULTS[path]!);
		const { q: _q, ...rest } = p.filter;
		// `q` where it was, as the list's own search leaves it.
		void rowsOf(path, paramsSearch({ ...p, filter: text ? { ...p.filter, q: text } : rest, page: 1 }));
	}, 180);
}
