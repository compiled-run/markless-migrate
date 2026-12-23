import type { Offered } from '../server/pages/values.ts';

/** What a filter form can offer for a field, a property, or as saved segments; good for a minute, as in the original. */
const kept = new Map<string, { at: number; answer: Offered[] }>();

export async function loadOffers(params: Record<string, string>, signal?: AbortSignal): Promise<Offered[]> {
	const path = `/api/view/values?${new URLSearchParams({ ...params, path: location.pathname, query: location.search })}`;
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
