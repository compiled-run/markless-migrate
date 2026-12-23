// A part a page asks for by itself. As the original's query cache does, an answer is good for a minute.
import type { Parts } from '../server/parts.ts';

const kept = new Map<string, { at: number; answer: Promise<unknown> }>();

/** `query` is the page's own search, so that the part is about the same range and filters. */
export async function loadPart<Name extends keyof Parts>(
	name: Name,
	place: { readonly website: string; readonly query: string },
	asked: Readonly<Record<string, string>> = {},
): Promise<Parts[Name]> {
	const path = `/api/view/part/${name}?${new URLSearchParams({ ...asked, ...place, path: location.pathname })}`;
	const found = kept.get(path);
	if (found && Date.now() - found.at < 60_000) return found.answer as Promise<Parts[Name]>;
	const answer = ask(path);
	if (kept.size > 50) kept.delete(kept.keys().next().value!);
	kept.set(path, { at: Date.now(), answer });
	answer.catch(() => kept.delete(path));
	return answer as Promise<Parts[Name]>;
}

async function ask(path: string): Promise<unknown> {
	const share = document.querySelector<HTMLElement>('[data-share-token]')?.dataset.shareToken;
	const response = await fetch(path, { headers: share ? { 'x-umami-share-token': share } : {} });
	if (!response.ok)
		throw new Error((await response.json().catch(() => null))?.error?.message ?? 'Something went wrong');
	return response.json();
}

/** Something was saved or deleted: every part is asked for again, or those called `name`. */
export function forgetParts(name?: keyof Parts): void {
	for (const path of kept.keys()) if (!name || path.startsWith(`/api/view/part/${name}?`)) kept.delete(path);
}
