// The order a company's contacts were put in outlasts Refresh, as in the original, and nothing else: the page read again has to be
// told of it, by a cookie that is there for that one request.
import type { ContactSort } from './company-show.ts';

const COOKIE = 'atomic_sorted';
const SORTED = new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.(last_name|first_name|last_seen)\\.(ASC|DESC)(?:;|$)`);

/** As the page asked for again is to be sorted. */
export function sortedAgain(cookies: string, company?: number): ContactSort | undefined {
	const [, of, field, order] = SORTED.exec(cookies) ?? [];
	return field && (company === undefined || Number(of) === company) ? { field, order: order as ContactSort['order'] } : undefined;
}

/** Says how the list shown is sorted (`data-sorted`); the function given back ends that, called once the page read again is in place. */
export function holdSorted(): () => void {
	const sorted = document.querySelector<HTMLElement>('[data-sorted]')?.dataset.sorted;
	if (!sorted) return () => {};
	document.cookie = `${COOKIE}=${sorted}; Path=/; Max-Age=10; SameSite=Lax`;
	return () => void (document.cookie = `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`);
}
