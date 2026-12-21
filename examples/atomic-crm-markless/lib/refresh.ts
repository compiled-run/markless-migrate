// ra-core's useRefresh, for the port's server-rendered lists: the page is rendered again by the server at its
// address, so rows a change added come from the server (Markless cannot add rows in the browser that the server did
// not send; LOG M11). `navigate()` to the address already shown does nothing, so the Navigation API's reload is used
// (the router renders the page in place for it); a browser without it reloads the document.
export function refresh(): Promise<void> {
	const nav = (globalThis as { navigation?: { reload(): { finished: Promise<unknown> } } }).navigation;
	if (nav) return nav.reload().finished.then(() => undefined, () => undefined);
	location.reload();
	return new Promise(() => {});
}
