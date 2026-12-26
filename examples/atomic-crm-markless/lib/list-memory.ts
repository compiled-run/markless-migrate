// ra-core's memory of a list (useListParams, useRecordSelection), under its own keys in localStorage: a list comes back
// as it was left (filter, sort, page) from a link, a typed address or after a save, with its ticked rows. The address
// always carries what is shown, so a list's bare address is filled in: by the boot script (document.tsui) as a document
// loads, by `listAddress` for the app's own links and navigations. Signing out forgets it all.
import { LIST_DEFAULTS, paramsSearch, type ListParams } from './list-params.ts';
import { showTheme } from './theme.ts';

const LISTS = ['/contacts', '/companies', '/deals', '/sales'];
const PREFIX = 'RaStoreCRM.';
const paramsKey = (path: string) => `${PREFIX}${path.slice(1)}.listParams`;
const SELECTED = `${PREFIX}contacts.selectedIds`;
/** The deals board stays filtered behind an open deal, whose address says nothing of it: the server reads it here. */
const BOARD_COOKIE = 'atomic_deals';

const read = <T>(key: string): T | undefined => {
	try {
		return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined;
	} catch {
		return undefined;
	}
};

/** The parameters in a list's address are what it comes back with. */
export function rememberList(path: string, address: string): void {
	const q = new URLSearchParams(address);
	if (!LISTS.includes(path) || !q.has('filter')) return;
	const object = (name: string) => {
		try {
			return JSON.parse(q.get(name) ?? '{}');
		} catch {
			return {};
		}
	};
	const shown = q.has('displayedFilters') ? { displayedFilters: object('displayedFilters') } : {};
	// A phone's list grows by a larger page (LOG M11); the original's by further pages it does not keep.
	const perPage = path === '/contacts' && matchMedia('(max-width: 767px)').matches ? 25 : Number(q.get('perPage')) || 25;
	localStorage.setItem(paramsKey(path), JSON.stringify({ ...shown, filter: object('filter'), order: q.get('order') ?? 'ASC', page: Number(q.get('page')) || 1, perPage, sort: q.get('sort') ?? 'id' }));
	if (path === '/deals') document.cookie = `${BOARD_COOKIE}=${encodeURIComponent(address)};path=/;max-age=31536000;samesite=lax`;
}

/** A list's address, with what it was left with; the plain one for a list as it comes (ra-core: "to keep the URL simple when possible"). */
export function listAddress(path: string): string {
	const p = read<ListParams>(paramsKey(path));
	const plain = LIST_DEFAULTS[path];
	if (!p?.filter || (plain && !Object.keys(p.filter).length && p.page === 1 && p.sort === plain.sort && p.order === plain.order && p.perPage === plain.perPage)) return path;
	return `${path}${paramsSearch(p)}`;
}

const selectedIds = (): number[] => read<number[]>(SELECTED) ?? [];
export const keepSelected = (ids: readonly number[]): void => localStorage.setItem(SELECTED, JSON.stringify(ids));

/** On the contacts list: tells it (`selectionload`) of the rows ticked before. */
export const restoreSelection = (list: HTMLElement) => {
	const ids = selectedIds();
	if (ids.length) list.dispatchEvent(new CustomEvent('selectionload', { detail: ids }));
};

/** As ra-core's logout resets its store. */
export function forgetLists(): void {
	for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
	showTheme(); // forgotten with the rest
	document.cookie = `${BOARD_COOKIE}=;path=/;max-age=0`;
}

/** The board's address as it was left, for the pages that open a deal over it (`cookies` on the server). */
export function boardSearch(cookies: string): string {
	const found = cookies.split('; ').find((c) => c.startsWith(`${BOARD_COOKIE}=`));
	try {
		return found ? decodeURIComponent(found.slice(BOARD_COOKIE.length + 1)) : '';
	} catch {
		return '';
	}
}

/** On the layouts' root: keeps the address of the list shown, and fills in the bare ones of links as they are used. */
export const listMemory = (_el: HTMLElement) => {
	rememberList(location.pathname, location.search);
	const fill = (event: Event) => {
		const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
		if (!link) return;
		const path = link.search ? '' : link.pathname;
		if (link.origin !== location.origin || !LISTS.includes(path)) return;
		// Only for this press: the link itself names the list, as the original's.
		const own = link.getAttribute('href')!;
		const address = listAddress(path);
		link.setAttribute('href', address);
		// The list as it is shown already: a step of its own to go back from, as the original's link to the bare address is. The
		// router takes the place of the step it finds for the same address.
		const { button, metaKey, ctrlKey, shiftKey, altKey } = event as MouseEvent;
		if (event.type === 'click' && !button && !metaKey && !ctrlKey && !shiftKey && !altKey && !event.defaultPrevented && address !== own && address === location.pathname + location.search) history.pushState(null, '', address);
		setTimeout(() => link.setAttribute('href', own));
	};
	// A press with another button or a key opens it elsewhere (`auxclick`). The boot script (document.tsui) listens: the router
	// takes a link to the page shown before any listener added later, and would go to the bare address.
	const presses = window as { atomicPressed?: (event: Event) => void };
	presses.atomicPressed = fill;
	return () => {
		if (presses.atomicPressed === fill) presses.atomicPressed = undefined;
	};
};
