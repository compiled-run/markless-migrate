// POST /api/functions/v1/users: an administrator creates a user and its sale, and the user gets an invitation email.
import type { EndpointHttpContext } from '@markless/router';
import { createSale } from '../../../server/functions.ts';
import { bodyOf, json, originOf, withSale } from '../../../server/http.ts';

export default function create(ctx: EndpointHttpContext) {
	return withSale(ctx, async (sale, db) => json({ data: await createSale(db, originOf(ctx), sale, await bodyOf(ctx.request)) }));
}
