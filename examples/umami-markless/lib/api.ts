// Requests from handlers in the browser, as the original's useApi sends them: its token, its errors.
import { httpDelete, httpGet, httpPatch, httpPost, httpPut, type FetchResponse } from '@/lib/fetch';
import { t } from './i18n.ts';
import { savedToken } from './session.ts';

type Send = (path: string, params?: object, headers?: object) => Promise<FetchResponse>;

/** A share page puts its token on <body>, for the few reads its own handlers make. */
function headers(): Record<string, string> {
	const share = document.querySelector<HTMLElement>('[data-share-token]')?.dataset.shareToken;
	if (share) return { 'x-umami-share-token': share, 'x-umami-share-context': '1' };
	return { authorization: `Bearer ${savedToken()}` };
}

const send =
	(method: Send) =>
	async <T = any>(path: string, params: object = {}): Promise<T> => {
		const { ok, data } = await method(`/api${path}`, params, headers());
		if (ok) return data;
		const { message, code, status } = data?.error ?? {};
		throw Object.assign(new Error(message ?? 'Unknown error'), { code, status });
	};

export const api = {
	get: send(httpGet),
	post: send(httpPost),
	put: send(httpPut),
	patch: send(httpPatch),
	/** Not `delete`: Markless takes `anything.delete()` in a handler for a write to a collection and refuses it (log 19). */
	remove: send(httpDelete),
};

export function errorText(error: unknown): string {
	const { code, message } = (error ?? {}) as { code?: string; message?: string };
	return code ? t(`message.${code}`) : (message ?? 'Unknown error');
}
