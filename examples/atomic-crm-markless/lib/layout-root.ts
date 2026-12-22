// What the layouts' root element does for the whole page (behaviour on <div id="root">).
import { commandKeys } from './command-keys.ts';
import { listMemory } from './list-memory.ts';
import { markdown } from './markdown.ts';
import { menuKeys } from './menu-keys.ts';
import { notify, replayToasts } from './notify.ts';
import { popups } from './popups.ts';
import { refresh } from './refresh.ts';
import { tooltips } from './tooltips.ts';

/** The layouts' root: when the window crosses 768 px the page is drawn again for the other admin, as the original's
 * useIsMobile swaps them; once, too, when it was drawn before the cookies were right. The boot script (document.tsrx), listening first, has set the cookies. */
const followViewport = () => {
	const narrow = matchMedia('(max-width: 767px)');
	const redraw = () => void refresh();
	narrow.addEventListener('change', redraw);
	const page = globalThis as { __atomicStale?: string };
	if (page.__atomicStale === location.pathname) redraw();
	page.__atomicStale = undefined;
	return () => narrow.removeEventListener('change', redraw);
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
			if (toaster) replayToasts(toaster);
		}, ms);
};

export const layoutRoot = (el: HTMLElement) => {
	serverNotice();
	const stops = [followViewport(), listMemory(el), markdown(el), tooltips(el), menuKeys(el), commandKeys(el), popups(el)];
	return () => stops.forEach((stop) => stop());
};
