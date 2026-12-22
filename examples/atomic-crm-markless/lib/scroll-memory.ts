// ra-core's RestoreScrollPosition (Resource.tsx) around every list: how far a list was scrolled is kept under its key in
// localStorage, and a list come back to from a link or with the browser's back goes there once. After
// a save (ra-core's redirect) it starts at the top. The deals board stays under its dialogs: they are the same list.
import { redrawing } from './refresh.ts';

const listOf = (path: string) => /^\/(?:(contacts|companies|sales)$|(deals)(?:\/|$))/.exec(path)?.slice(1).find(Boolean);

/** How the page shown was come to. */
let arrived: 'document' | 'link' | 'redirect' = 'document';
let page: string | undefined;
let waiting: ReturnType<typeof setTimeout> | undefined;

/** Behaviour on the layouts' root. */
export const scrollMemory = (_el: HTMLElement) => {
	const here = listOf(location.pathname);
	const key = `RaStoreCRM.${here}.list.scrollPosition`;
	const entered = (here ?? location.pathname) !== page && !redrawing();
	page = here ?? location.pathname;
	// A document starts without its rows in the original: there is nothing to scroll to yet, and the place is forgotten.
	if (entered && here && arrived === 'document') localStorage.removeItem(key);
	if (entered && here && arrived === 'link') {
		const kept = Number(localStorage.getItem(key) ?? NaN);
		if (!Number.isNaN(kept)) {
			localStorage.removeItem(key);
			// The router scrolls to the top once the page is in place.
			const router = (globalThis as { navigation?: { transition?: { finished: Promise<void> } | null } }).navigation;
			void Promise.resolve(router?.transition?.finished).catch(() => {}).then(() => requestAnimationFrame(() => listOf(location.pathname) === here && scrollTo(0, kept)));
		}
	}
	if (entered) arrived = 'redirect';
	const scrolled = () => {
		if (!here || redrawing()) return;
		clearTimeout(waiting);
		waiting = setTimeout(() => listOf(location.pathname) === here && localStorage.setItem(key, String(scrollY)), 250);
	};
	const link = (event: Event) => {
		if ((event.target as Element | null)?.closest?.('a[href]')) arrived = 'link';
	};
	const back = () => (arrived = 'link');
	addEventListener('scroll', scrolled);
	addEventListener('click', link, true);
	addEventListener('popstate', back, true);
	return () => {
		removeEventListener('scroll', scrolled);
		removeEventListener('click', link, true);
		removeEventListener('popstate', back, true);
	};
};
