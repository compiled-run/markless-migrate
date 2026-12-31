// Element behaviours (`attach`) shared by components. A behaviour never writes state: it dispatches a DOM event on
// its element, and the component's own handler for that event (`on<Event>`) updates state.
import { navigate } from '@markless/router';

export { placePopup, touched } from './popups.ts';

/** InfinitePagination: sends `loadmore` each time the element comes into view (the list then grows). */
export const loadMore = (el: HTMLElement) => {
	if (!el.dataset.more) return {};
	let inView = false;
	const observer = new IntersectionObserver((entries) => {
		const now = entries.some((e) => e.isIntersecting);
		if (now && !inView) el.dispatchEvent(new CustomEvent('loadmore', { bubbles: true }));
		inView = now;
	});
	observer.observe(el);
	return { cleanup: () => observer.disconnect() };
};

let filterSheetOpen = false;
/** The mobile "Add filter" sheet stays open while a filter in it navigates (the original changes the list behind
 * it): the sheet notes it is open, and the list drawn for the new address reopens it (event `reopensheet`). A page
 * loaded anew starts with it closed, as the original does. */
export const markFilterSheet = (open: boolean) => {
	filterSheetOpen = open;
};
export const reopenFilterSheet = (el: HTMLElement) => {
	if (filterSheetOpen) requestAnimationFrame(() => el.dispatchEvent(new CustomEvent('reopensheet')));
};

/** /auth-callback (ra-supabase's AuthCallback): an invite or recovery goes on to /set-password with the same query,
 * anything else to the dashboard. */
export const authCallback = (_el: HTMLElement) => {
	const type = new URLSearchParams(location.search).get('type');
	void navigate(type === 'invite' || type === 'recovery' ? `/set-password${location.search}` : '/');
	return {};
};
/** /set-password without a link's token (ra-supabase-core's useSupabaseAccessToken): on to the dashboard, or from there to the sign-in page. */
export const withoutToken = (_el: HTMLElement) => {
	void navigate('/');
	return {};
};

/** A sort menu shows the directions to choose from next as it fades: written into its lines, for Markless takes it out of the
 * page before it would draw them. `now`: what the list is sorted by from here on, by the line's place. */
export const turnSortMenu = (positioner: string, now: number, order: string): void => {
	for (const [at, item] of [...(document.getElementById(positioner)?.querySelectorAll('[role="menuitem"]') ?? [])].entries())
		for (const node of item.childNodes) if (node.nodeType === Node.TEXT_NODE) node.nodeValue = node.nodeValue!.replace(/(?:a|de)scending/, at === now && order === 'ASC' ? 'descending' : 'ascending');
};
