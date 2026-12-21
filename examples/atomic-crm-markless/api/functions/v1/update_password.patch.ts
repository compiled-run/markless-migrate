// PATCH /api/functions/v1/update_password: sends the signed-in user a password reset email.
import type { EndpointHttpContext } from '@markless/router';
import { sendPasswordReset } from '../../../server/auth.ts';
import { json, originOf, withSale } from '../../../server/http.ts';

export default function updatePassword(ctx: EndpointHttpContext) {
	return withSale(ctx, async (sale, db) => {
		await sendPasswordReset(db, originOf(ctx), sale);
		return json({ data: {} });
	});
}
