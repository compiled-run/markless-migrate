import type { RealtimeView } from '../server/pages/realtime.ts';

/** The last half hour of a site, as it is now. */
export async function loadLive(websiteId: string, domain: string, signal?: AbortSignal): Promise<RealtimeView> {
	const share = document.querySelector<HTMLElement>('[data-share-token]')?.dataset.shareToken;
	const response = await fetch(`/api/view/realtime?${new URLSearchParams({ website: websiteId, domain })}`, {
		signal,
		headers: share ? { 'x-umami-share-token': share } : {},
	});
	if (!response.ok) throw new Error(`The live view answered ${response.status}`);
	return response.json();
}
