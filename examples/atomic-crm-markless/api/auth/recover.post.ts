// POST /api/auth/recover {email}: a password reset email (the same answer whether or not the address has a user).
import type { EndpointHttpContext } from '@markless/router';
import { requestRecovery } from '../../server/auth.ts';
import { bodyOf, db, errorResponse, json, originOf } from '../../server/http.ts';

export default async function recover(ctx: EndpointHttpContext) {
	try {
		const { email } = await bodyOf(ctx.request);
		await requestRecovery(db(), originOf(ctx), String(email ?? ''));
		return json({});
	} catch (error) {
		return errorResponse(error);
	}
}
