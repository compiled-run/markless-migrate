// What the layouts' root element does for the whole page (behaviour on <div id="root">).
import { readAgain } from './again.ts';
import { atOnce } from './at-once.ts';
import { commandKeys } from './command-keys.ts';
import { HttpError } from './data.ts';
import { listMemory } from './list-memory.ts';
import { markdown } from './markdown.ts';
import { menuKeys } from './menu-keys.ts';
import { live, notify, TOAST_EVENT } from './notify.ts';
import { pagesAhead } from './page-ahead.ts';
import { popups } from './popups.ts';
import { scrollMemory } from './scroll-memory.ts';
import { tabKeys } from './tab-keys.ts';
import { tooltips } from './tooltips.ts';

/** The layouts' root: when the window crosses 768 px the page is drawn again for the other admin, as the original's
 * useIsMobile swaps them. The boot script (document.tsui) keeps the cookies. One reading at a time, until the
 * page is the one for the window: crossed back while it is read, a second reading would be given the first one's page. */
let drawnNarrow: boolean | undefined;
let drawing = false;
const followViewport = () => {
	const narrow = matchMedia('(max-width: 767px)');
	drawnNarrow ??= narrow.matches;
	const redraw = async () => {
		if (drawing) return;
		drawing = true;
		try {
			while (drawnNarrow !== narrow.matches) {
				drawnNarrow = narrow.matches;
				// `matches` is ahead of the event the boot script waits for
				document.cookie = `atomic_mobile=${drawnNarrow ? 1 : 0};path=/;max-age=31536000;samesite=lax`;
				await readAgain();
			}
		} finally {
			drawing = false;
		}
	};
	narrow.addEventListener('change', redraw);
	void redraw(); // crossed while this root was on its way: nobody listened
	return () => narrow.removeEventListener('change', redraw);
};

/** The link or button of the app's own bars that has the focus: what it says and where it leads. */
let focused = '';

/** The original's bars stay from page to page, and what was pressed in them keeps the focus; here some pages come with bars of their own. */
const keepFocus = (root: HTMLElement) => {
	const name = (el: Element) => [el.tagName, el.getAttribute('href')?.replace(/\?.*/, ''), el.getAttribute('aria-label'), el.id || el.textContent?.trim()].join('|');
	const bars = 'header, nav';
	if (focused && document.activeElement === document.body) [...root.querySelectorAll<HTMLElement>(`:is(${bars}) :is(a[href], button)`)].find((el) => name(el) === focused)?.focus({ preventScroll: true });
	const focus = (event: Event) => {
		const el = event.target as Element;
		// (A page asked for ahead is asked for by a focus nothing has.)
		if (el !== document.activeElement) return;
		focused = el.closest(bars) && !el.closest('main') ? name(el) : '';
	};
	addEventListener('focusin', focus, true);
	return () => removeEventListener('focusin', focus, true);
};

/** Failures said already: one can come as a rejection and again as an error, and is one failure. */
const said = new WeakSet<Error>();
/** A save or a read that failed, where nothing else says so: ra-core's error notification. */
const sayFailures = () => {
	const say = (reason: unknown) => {
		if (!(reason instanceof Error) || said.has(reason)) return;
		said.add(reason);
		if (reason instanceof HttpError || (reason instanceof TypeError && /fetch|network|load failed/i.test(reason.message))) notify(reason.message || 'ra.notification.http_error', { type: 'error' });
	};
	const rejected = (event: PromiseRejectionEvent) => say(event.reason);
	const thrown = (event: ErrorEvent) => say(event.error);
	addEventListener('unhandledrejection', rejected);
	addEventListener('error', thrown);
	return () => {
		removeEventListener('unhandledrejection', rejected);
		removeEventListener('error', thrown);
	};
};

/** What the server had to say of the address asked for: it names a record that is not there (middleware/request.ts). */
const serverNotice = () => {
	// It names the list it is for: a page being left, still starting, would take it otherwise.
	if (`/${/(?:^|; )atomic_notice=missing\.(\w+)/.exec(document.cookie)?.[1]}` !== location.pathname) return;
	document.cookie = 'atomic_notice=; Path=/; Max-Age=0';
	notify('ra.notification.item_doesnt_exist', { type: 'error' });
	// Said as the page starts: the toaster may not listen yet. It takes a toast it has only once, and none that is closed.
	for (const ms of [300, 1000, 2500])
		setTimeout(() => {
			const toaster = document.querySelector<HTMLElement>('[data-atomic-toaster]');
			if (toaster) for (const toast of live.values()) toaster.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: toast }));
		}, ms);
};

export const layoutRoot = (el: HTMLElement) => {
	serverNotice();
	const stops = [sayFailures(), followViewport(), keepFocus(el), atOnce(el), listMemory(el), scrollMemory(el), markdown(el), tooltips(el), menuKeys(el), tabKeys(el), commandKeys(el), popups(el), pagesAhead(el)];
	dispatchEvent(new CustomEvent('atomicawake')); // lib/drawn.ts
	return () => stops.forEach((stop) => stop());
};
