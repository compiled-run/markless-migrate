// POST /api/auth/logout: ends the session.
import type { EndpointHttpContext } from '@markless/router';
import { sessionCookie, signOut } from '../../server/auth.ts';
import { db, isSecure } from '../../server/http.ts';

export default async function logout(ctx: EndpointHttpContext) {
	await signOut(db(), ctx.request.headers.get('cookie'));
	return new Response(null, { status: 204, headers: { 'set-cookie': sessionCookie(null, isSecure(ctx)) } });
}
