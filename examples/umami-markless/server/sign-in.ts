// Who is asking for a page. The original keeps its token in localStorage only; its pages are drawn in the browser. Here
// the server draws them, so a sign-in also sets the token as an HttpOnly cookie.
import { useRequest } from 'nitro/context';
import { checkAuth } from '@/lib/auth';
import { readCookie, SESSION_COOKIE } from './cookies.ts';

export function sessionCookie(token: string, request: Request): string {
	const https = new URL(request.url).protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
	const age = token ? 31536000 : 0;
	return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${https ? '; Secure' : ''}`;
}

/** The answer of a route that signs someone in, with the cookie beside the token it gives. */
export async function withSession(answer: Response | Promise<Response>, request: Request): Promise<Response> {
	const response = await answer;
	if (!response.ok) return response;
	const text = await response.text();
	const headers = new Headers(response.headers);
	const { token } = JSON.parse(text) as { token?: string };
	if (token) headers.append('set-cookie', sessionCookie(token, request));
	return new Response(text, { status: response.status, headers });
}

/** The sign-in of the visitor whose page is being drawn, or null. */
export async function signIn(request: Request = useRequest()) {
	const token = readCookie(SESSION_COOKIE, request);
	if (!token) return null;
	const auth = await checkAuth(new Request(request.url, { headers: { authorization: `Bearer ${token}` } }));
	return auth?.user ? { ...auth, user: auth.user } : null;
}
