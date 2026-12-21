// POST /api/auth/set-password {token, password}: from an invite or recovery link; signs the user in.
import type { EndpointHttpContext } from '@markless/router';
import { sessionCookie, setPassword } from '../../server/auth.ts';
import { bodyOf, db, errorResponse, isSecure, json } from '../../server/http.ts';

export default async function set(ctx: EndpointHttpContext) {
	try {
		const { token, password } = await bodyOf(ctx.request);
		const signed = await setPassword(db(), String(token ?? ''), String(password ?? ''));
		return json({ sale: signed.sale }, { headers: { 'set-cookie': sessionCookie(signed.token, isSecure(ctx)) } });
	} catch (error) {
		return errorResponse(error);
	}
}
