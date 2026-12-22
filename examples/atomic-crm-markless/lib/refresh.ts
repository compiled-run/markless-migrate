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

/** The page is being drawn again, not visited. */
export const redrawing = (): boolean => running !== undefined;

export function refresh(): Promise<void> {
	again = true;
	running ??= (async () => {
		try {
			while (again) {
				again = false;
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
