// ra-core's useRefresh, for the few places that ask for it by hand: the header's Refresh, a phone's pull, a window that becomes a
// phone's, a list whose rows went. (After a save Markless loads a page's values again by itself.) Going to the page shown reads
// it again; what is typed, open and focused in it stays, as in the original.
import { navigate } from '@markless/router';
import { holdSorted } from './company-sort.ts';
import { holdFocus, holdTyped } from './focus.ts';
import { loading } from './loading.ts';
import { holdPopups } from './popups.ts';

export async function readAgain(): Promise<void> {
	const back = [holdSorted(), holdTyped(), holdPopups(), holdFocus()];
	await loading(navigate(location.pathname + location.search + location.hash, { replace: true, scroll: false }));
	for (const put of back) put();
}
