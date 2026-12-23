// Lists a page asks for by itself. As the original's query cache does, an answer is good for a minute.
import type { MetricsAnswer } from '../server/pages/metrics.ts';

const kept = new Map<string, { at: number; answer: MetricsAnswer }>();

export async function loadRows(params: Record<string, string>, signal?: AbortSignal): Promise<MetricsAnswer> {
	// Which list is open in full does not change any list
	const query = new URLSearchParams(params.query);
	query.delete('view');
	const path = `/api/view/metrics?${new URLSearchParams({ ...params, query: query.toString() })}`;
	const found = kept.get(path);
	if (found && Date.now() - found.at < 60_000) return found.answer;
	const share = document.querySelector<HTMLElement>('[data-share-token]')?.dataset.shareToken;
	const response = await fetch(path, { signal, headers: share ? { 'x-umami-share-token': share } : {} });
	if (!response.ok)
		throw new Error((await response.json().catch(() => null))?.error?.message ?? 'Something went wrong');
	const answer = (await response.json()) as MetricsAnswer;
	if (kept.size > 50) kept.delete(kept.keys().next().value!);
	kept.set(path, { at: Date.now(), answer });
	return answer;
}
