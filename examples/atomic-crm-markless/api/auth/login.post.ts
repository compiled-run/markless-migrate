// POST /api/auth/login {email, password}: GoTrue's password sign-in; the session is an HttpOnly cookie.
import type { EndpointHttpContext } from '@markless/router';
import { sessionCookie, signIn } from '../../server/auth.ts';
import { bodyOf, db, errorResponse, isSecure, json } from '../../server/http.ts';

export default async function login(ctx: EndpointHttpContext) {
	try {
		const { email, password } = await bodyOf(ctx.request);
		const { token, sale } = await signIn(db(), String(email ?? ''), String(password ?? ''));
		return json({ sale }, { headers: { 'set-cookie': sessionCookie(token, isSecure(ctx)) } });
	} catch (error) {
		return errorResponse(error);
	}
}
