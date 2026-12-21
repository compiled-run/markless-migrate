// POST /api/auth/signup {email, password, first_name, last_name}: the first user only (handle_new_user).
import type { EndpointHttpContext } from '@markless/router';
import { sessionCookie, signUp } from '../../server/auth.ts';
import { bodyOf, db, errorResponse, isSecure, json } from '../../server/http.ts';

export default async function signup(ctx: EndpointHttpContext) {
	try {
		const body = await bodyOf(ctx.request);
		const { token, sale } = await signUp(db(), { email: String(body.email ?? ''), password: String(body.password ?? ''), first_name: body.first_name, last_name: body.last_name });
		return json({ sale }, { headers: { 'set-cookie': sessionCookie(token, isSecure(ctx)) } });
	} catch (error) {
		return errorResponse(error);
	}
}
