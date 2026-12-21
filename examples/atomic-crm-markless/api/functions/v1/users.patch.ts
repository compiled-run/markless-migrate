// PATCH /api/functions/v1/users: a user updates their own sale, or an administrator any sale.
import type { EndpointHttpContext } from '@markless/router';
import { patchSale } from '../../../server/functions.ts';
import { bodyOf, json, withSale } from '../../../server/http.ts';

export default function patch(ctx: EndpointHttpContext) {
	return withSale(ctx, async (sale, db) => json({ data: await patchSale(db, sale, await bodyOf(ctx.request)) }));
}
