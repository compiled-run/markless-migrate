// ra-core's useRefresh, for the port's server-rendered lists: the page is rendered again by the server at its
// address, so rows a change added come from the server (Markless cannot add rows in the browser that the server did
// not send; LOG M11). `navigate()` to the address already shown does nothing and the router does not take a reload
// (Markless 0.25.0 router: `navigationType === "reload"` is left to the browser), so this reloads the document.
export function refresh(): Promise<void> {
	const nav = (globalThis as { navigation?: { reload(): { finished: Promise<unknown> } } }).navigation;
	if (nav) return nav.reload().finished.then(() => undefined, () => undefined);
	location.reload();
	return new Promise(() => {});
}
