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

/**
 * Base UI's positioner (Floating UI): places the positioner with id `positioner` against the element with id `anchor`,
 * on `side` with `align`, `offset` px away, writing the inline style Base UI writes (absolute, translate, the
 * --available-* and --anchor-* variables, --transform-origin), and focuses the popup in it. Called from the handler
 * that opens it, after the page shows it.
 */
export function placePopup(anchor: string, positioner: string, side: 'bottom' | 'top' | 'right' | 'left' = 'bottom', align: 'start' | 'center' | 'end' = 'start', offset = 4): void {
	const place = () => {
		const target = document.getElementById(anchor);
		const el = document.getElementById(positioner);
		if (!target || !el || el.hidden) return;
		const a = target.getBoundingClientRect();
		const popup = (el.querySelector('[role=menu],[role=dialog],[role=listbox],[data-slot$=content]') ?? el) as HTMLElement;
		const p = popup.getBoundingClientRect();
		const vw = document.documentElement.clientWidth;
		const vh = document.documentElement.clientHeight;
		let x = align === 'start' ? a.left : align === 'end' ? a.right - p.width : a.left + a.width / 2 - p.width / 2;
		let y = side === 'bottom' ? a.bottom + offset : side === 'top' ? a.top - offset - p.height : a.top;
		if (side === 'right') x = a.right + offset;
		if (side === 'left') x = a.left - offset - p.width;
		x = Math.max(5, Math.min(x, vw - p.width - 5));
		const availableHeight = side === 'bottom' ? vh - a.bottom - offset - 5 : side === 'top' ? a.top - offset - 5 : vh - 10;
		const originX = align === 'end' ? '100%' : align === 'start' ? '0px' : '50%';
		const originY = side === 'bottom' ? `-${offset}px` : side === 'top' ? `calc(100% + ${offset}px)` : '0px';
		el.setAttribute('style', `position: absolute; top: 0px; left: 0px; --available-width: ${vw - 10}px; --available-height: ${Math.round(availableHeight)}px; --anchor-width: ${Math.round(a.width)}px; --anchor-height: ${Math.round(a.height)}px; --transform-origin: ${originX} ${originY}; transform: translate(${Math.round(x + scrollX)}px, ${Math.round(y + scrollY)}px);`);
		if (!popup.contains(document.activeElement)) popup.focus({ preventScroll: true });
	};
	requestAnimationFrame(() => requestAnimationFrame(place));
}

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
