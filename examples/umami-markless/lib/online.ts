import { api } from './api.ts';

/** Asks every minute how many are on a site and says so with a `now` event. */
export const everyMinute = (websiteId: string) => (element: HTMLElement) => {
	const timer = setInterval(async () => {
		if (!document.hidden)
			element.dispatchEvent(
				new CustomEvent('now', { detail: (await api.get(`/websites/${websiteId}/active`))?.visitors ?? 0 }),
			);
	}, 60_000);
	return () => clearInterval(timer);
};
