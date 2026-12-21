// ra-core's useRefresh, for the port's server-rendered lists: the page is fetched again at its address, so rows a
// change added come from the server (Markless cannot add rows in the browser that the server did not send; LOG M11).
import { navigate } from '@markless/router';

export function refresh(): Promise<void> {
	return navigate(location.pathname + location.search, { replace: true, scroll: false });
}
