import type { EndpointHttpContext } from '@markless/router';
import { getBearerToken } from '@/lib/auth';
import { sessionCookie, signIn } from '../../server/sign-in.ts';

/** Keeps a token this browser already has in localStorage as its sign-in cookie, once it is known to be good. */
export default async function open({ request }: EndpointHttpContext) {
	const token = getBearerToken(request);
	const cookie = token && sessionCookie(token, request);
	if (!cookie || !(await signIn(new Request(request.url, { headers: { cookie: cookie.split(';')[0]! } }))))
		return new Response(null, { status: 401 });
	return new Response(null, { status: 204, headers: { 'set-cookie': cookie } });
}
