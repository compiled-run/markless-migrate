// The step between a right password and being signed in. The password's answer is kept for this tab only, and once.
import { httpPost } from '@/lib/fetch';

const PARTIAL = 'umami.partial-token';

/** Hands the page what the password step left; without it there is nothing to do here. */
export function takePartialToken(element: HTMLElement): void {
	const token = sessionStorage.getItem(PARTIAL);
	if (!token) return location.replace('/login');
	sessionStorage.removeItem(PARTIAL);
	element.dispatchEvent(new CustomEvent('token', { detail: token }));
}

export async function verify(
	partial: string,
	body: { token?: string; backupCode?: string },
): Promise<{ token: string }> {
	const { ok, data } = await httpPost('/api/2fa/verify', body, { authorization: `Bearer ${partial}` });
	if (ok) return data;
	const { message, code, lockedUntil } = data?.error ?? {};
	throw Object.assign(new Error(message), { code, lockedUntil });
}

/** Another service signed the visitor in: keep its token and go on, but only to a page of this site. */
export async function arrive(): Promise<void> {
	const query = new URLSearchParams(location.search);
	const [url, token] = [query.get('url'), query.get('token')];
	if (!url || !token) return;
	if (!url.startsWith('/') || url.startsWith('//') || /[:\\]/.test(url)) return location.replace('/');
	localStorage.setItem('umami.auth', JSON.stringify(token));
	await fetch('/api/session', { method: 'POST', headers: { authorization: `Bearer ${token}` } });
	location.replace(url);
}
