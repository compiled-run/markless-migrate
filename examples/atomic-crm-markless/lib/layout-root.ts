// What the layouts' root element does for the whole page (behaviour on <div id="root">).
import { commandKeys } from './command-keys.ts';
import { listMemory } from './list-memory.ts';
import { menuKeys } from './menu-keys.ts';
import { popups } from './popups.ts';
import { refresh } from './refresh.ts';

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

export const layoutRoot = (el: HTMLElement) => {
	const stops = [followViewport(), listMemory(el), menuKeys(el), commandKeys(el), popups(el)];
	return () => stops.forEach((stop) => stop());
};
