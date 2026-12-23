// The router writes the next page's address when the page is there; what the browser has of it (lib/page-ahead.ts,
// lib/deal-ahead.ts) is seen before. Back in between left the page before that one, a step too far. So the press adds
// the next page's entry to the history itself, still with the address left, and the page replaces it. Back then comes to the
// same address, where the router lets go of the page on its way.
const REPLACE = 'data-markless-router-replace';

/** An entry was added, and its page has not come: also when it never will, as another link was pressed, or Back. */
const isKept = (): boolean => history.state?.atomicKept === true;

export function keepPlace(): void {
	// The router's own part goes along: how far the page left was scrolled is kept under its name.
	if (!isKept()) history.pushState({ ...history.state, atomicKept: true }, '');
}

/** At a press on a link, or the router's own on one of `navigate`: the page takes the entry kept for it, if there is one. */
export function takePlace(link: HTMLAnchorElement): void {
	if (!isKept() || link.hasAttribute(REPLACE)) return;
	link.setAttribute(REPLACE, '');
	// Only for this press. The link of `navigate` is gone by then.
	setTimeout(() => link.isConnected && link.removeAttribute(REPLACE));
}
