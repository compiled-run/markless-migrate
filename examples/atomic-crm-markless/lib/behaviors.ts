// Element behaviours (`attach`) shared by components. A behaviour never writes state: it dispatches a DOM event on
// its element, and the component's own handler for that event (`on<Event>`) updates state.
import { navigate } from '@markless/router';

/** Base UI's Avatar shows its image only once it has loaded: try the source, and tell the element (`avatarload`). */
export const loadImage = (el: HTMLElement) => {
	// The source is read off the element: a prop handed to a behaviour is not there after the page resumes.
	const src = el.dataset.src;
	if (!src) return;
	const img = new Image();
	img.onload = () => {
		if (el.isConnected) el.dispatchEvent(new CustomEvent('avatarload'));
	};
	img.src = src;
	return () => {
		img.onload = null;
	};
};

export { placePopup } from './popups.ts';

/** Moves focus into a popup when it opens (Base UI focuses the popup itself). */
export const focusOnOpen = (el: HTMLElement) => {
	el.focus({ preventScroll: true });
};

/** InfinitePagination: sends `loadmore` each time the element comes into view (the list then grows). */
export const loadMore = (el: HTMLElement) => {
	if (!el.dataset.more) return {};
	let inView = false;
	const observer = new IntersectionObserver((entries) => {
		const now = entries.some((e) => e.isIntersecting);
		if (now && !inView) el.dispatchEvent(new CustomEvent('loadmore', { bubbles: true }));
		inView = now;
	});
	observer.observe(el);
	return { cleanup: () => observer.disconnect() };
};

const FILTER_SHEET = 'atomic.filtersheet';
/** The mobile "Add filter" sheet stays open while a filter in it navigates (the original changes the list behind
 * it): the sheet notes it is open, and the list drawn for the new address reopens it (event `reopensheet`). */
export const markFilterSheet = (open: boolean) => {
	if (open) sessionStorage.setItem(FILTER_SHEET, '1');
	else sessionStorage.removeItem(FILTER_SHEET);
};
export const reopenFilterSheet = (el: HTMLElement) => {
	if (sessionStorage.getItem(FILTER_SHEET)) requestAnimationFrame(() => el.dispatchEvent(new CustomEvent('reopensheet')));
};

/** /auth-callback (ra-supabase's AuthCallback): an invite or recovery goes on to /set-password with the same query,
 * anything else to the dashboard. */
export const authCallback = (_el: HTMLElement) => {
	const type = new URLSearchParams(location.search).get('type');
	void navigate(type === 'invite' || type === 'recovery' ? `/set-password${location.search}` : '/');
	return {};
};
