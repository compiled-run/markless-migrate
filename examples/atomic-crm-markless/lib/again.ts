// ra-core's useRefresh, for the few places that ask for it by hand: the header's Refresh, a phone's pull, a window that becomes a
// phone's, a list whose rows went. (After a save Markless loads a page's values again by itself.) A value read on the server
// may depend on nothing but the page's address, so a counter, as a Reload button has it, is refused; the address is asked for with
// an empty parameter at its end, which no page reads, and put back.
import { navigate } from '@markless/router';
import { holdFocus, holdTyped } from './focus.ts';
import { loading } from './loading.ts';
import { holdPopups } from './popups.ts';

export async function readAgain(): Promise<void> {
	const { pathname, search, hash } = location;
	const asked = `${pathname}${search || '?'}&${hash}`;
	const back = [holdTyped(), holdPopups(), holdFocus()];
	try {
		await loading(navigate(asked, { replace: true, scroll: false }));
		for (const put of back) put();
	} finally {
		if (location.pathname + location.search + location.hash === asked) history.replaceState(history.state, '', pathname + search + hash);
	}
}
