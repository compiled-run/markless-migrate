// DELETE /api/rest/<resource>?<filter>: delete every row the filter matches, answering them.
import type { EndpointHttpContext } from '@markless/router';
import { json, withSale } from '../../server/http.ts';
import { deleteRows } from '../../server/write.ts';

export default function remove(ctx: EndpointHttpContext<{ resource: string }>) {
	return withSale(ctx, async (_sale, db) => json(await deleteRows(db, ctx.params.resource, ctx.url.searchParams)));
}
