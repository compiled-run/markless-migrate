import type { Offered } from '../server/pages/values.ts';

/** What a filter form can offer for a field, a property, or as saved segments; good for a minute, as in the original. */
const kept = new Map<string, { at: number; answer: Offered[] }>();

/** About the site of the page (components/website/header.tsrx) unless told: a prop does not reach a handler in what is drawn later (umami-LOG.md, finding 20). */
export async function loadOffers(params: Record<string, string>, signal?: AbortSignal): Promise<Offered[]> {
	const website = params.website || document.querySelector<HTMLElement>('[data-website]')?.dataset.website || '';
	const path = `/api/view/values?${new URLSearchParams({ ...params, website, path: location.pathname, query: location.search })}`;
	const found = kept.get(path);
	if (found && Date.now() - found.at < 60_000) return found.answer;
	const share = document.querySelector<HTMLElement>('[data-share-token]')?.dataset.shareToken;
	const response = await fetch(path, { signal, headers: share ? { 'x-umami-share-token': share } : {} });
	if (!response.ok) throw new Error('Something went wrong');
	const answer = (await response.json()) as Offered[];
	if (kept.size > 50) kept.delete(kept.keys().next().value!);
	kept.set(path, { at: Date.now(), answer });
	return answer;
}

/** Saved segments changed: ask for them again. */
export const forgetOffers = (): void => kept.clear();

/** What was given to the errors' filters, and the values of the page's own range, are asked for with the page, as in the original: the list is there when it is opened. */
export const askAhead = (ask: { readonly of: string; readonly name: string; readonly event: string }) => (): void => {
	if (ask.of === 'value' || ask.of === 'error') loadOffers({ ...ask, find: '', months: '' }).catch(() => undefined);
};
