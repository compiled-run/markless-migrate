// ra-core's useRefresh, for the port's server-rendered pages: the page shown is drawn again by the server, in place
// (the document, its scripts and the toasts stay), so rows a change added come from the server (Markless cannot add
// rows in the browser that the server did not send; LOG M11). The 0.25.0 router has no call for this: `navigate()` to
// the address already shown does nothing and it leaves `navigation.reload()` to the browser (LOG M23). An empty
// parameter (`?&`) makes the address another one to the router and the same one to every reader of its parameters;
// the address is put back once the page is in place.
import { navigate } from '@markless/router';
import { holdFocus } from './focus.ts';
import { loading } from './loading.ts';
import { send } from './page-memory.ts';

let running: Promise<void> | undefined;
let again = false;

/** A link to another page was pressed, and that page is still on its way: the address changes only with it. Drawing the page left
 * once more would take its place, and one stayed where one was. */
let leaving: { from: string; at: number } | undefined;
if (!import.meta.env.SSR) {
	// There (lib/layout-root.ts): coming back to where it was pressed is another matter.
	addEventListener('atomicawake', () => {
		if (leaving?.from !== location.href) leaving = undefined;
	});
	addEventListener('click', (event) => {
		// The router's own changes of page are clicks, too, on a link of its own.
		if (!event.isTrusted) return;
		const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
		if (!link || link.origin !== location.origin || link.pathname === location.pathname || link.target || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		leaving = { from: location.href, at: Date.now() };
	}, true);
}
const isLeaving = () => leaving !== undefined && leaving.from === location.href && Date.now() - leaving.at < 3000;

/** The page is being drawn again, not visited. */
export const redrawing = (): boolean => running !== undefined;

/** Lets go of a page on its way, so that it is not put in place. The router does so when asked for the page it has, which after
 * a redraw is the address with the empty parameter, whatever the address bar says: it is asked for both. */
export function dropRedraw(): void {
	const { state } = history;
	const shown = location.pathname + location.search + location.hash;
	for (const address of [shown, `${location.pathname}${location.search || '?'}&${location.hash}`]) {
		history.replaceState(state, '', address);
		void navigate(address, { replace: true, scroll: false });
	}
	history.replaceState(state, '', shown);
}

export function refresh(): Promise<void> {
	again = true;
	running ??= (async () => {
		try {
			while (again) {
				again = false;
				if (isLeaving()) return;
				const shown = location.pathname + location.search + location.hash;
				const asked = `${location.pathname}${location.search || '?'}&${location.hash}`;
				const refocus = holdFocus();
				const forget = send();
				try {
					await loading(navigate(asked, { replace: true, scroll: false }));
				} finally {
					forget();
					// Also when it failed; only when the visitor has not gone elsewhere meanwhile.
					if (location.pathname + location.search + location.hash === asked) history.replaceState(history.state, '', shown);
				}
				refocus();
			}
		} finally {
			running = undefined;
		}
	})();
	return running;
}
