// POST /api/rpc/global_search {query, resources, max_results}: the original's RPC of the same name.
import type { EndpointHttpContext } from '@markless/router';
import { globalSearch } from '../../server/functions.ts';
import { bodyOf, json, withSale } from '../../server/http.ts';

export default function search(ctx: EndpointHttpContext) {
	return withSale(ctx, async (_sale, db) => {
		const body = await bodyOf(ctx.request);
		return json(await globalSearch(db, String(body.query ?? ''), body.resources ?? null, body.max_results ?? 50));
	});
}
