// Signing in and out in the browser. The original keeps its token in localStorage and so does the port; the server also
// has it as an HttpOnly cookie, because it draws the pages (server/sign-in.ts).
import { getItem, removeItem, setItem } from '@/lib/storage';

const TOKEN = 'umami.auth';

export const savedToken = (): string | null => getItem(TOKEN) ?? null;
export const keepToken = (token: string): void => setItem(TOKEN, token);
export const dropToken = (): void => removeItem(TOKEN);

/** Gives the server the token this browser already has; false, and the token gone, when it is no longer good. */
export async function resumeSession(): Promise<boolean> {
	const token = savedToken();
	if (!token) return false;
	const { ok } = await fetch('/api/session', { method: 'POST', headers: { authorization: `Bearer ${token}` } });
	if (!ok) dropToken();
	return ok;
}

/** Where to go once signed in: the page asked for before, else `/`. */
export function nextPage(): string {
	const asked = /(?:^|; )umami\.asked=([^;]*)/.exec(document.cookie)?.[1];
	document.cookie = 'umami.asked=; path=/; max-age=0';
	const path = decodeURIComponent(asked ?? '');
	return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\') ? path : '/';
}

/** What `/` opens: the team someone was last in, or their own sites. */
export function homePage(): string {
	const team = getItem('umami.last-team');
	return team ? `/teams/${team}/websites` : '/websites';
}
