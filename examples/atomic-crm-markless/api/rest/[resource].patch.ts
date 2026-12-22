// PATCH /api/rest/<resource>?<filter>: update every row the filter matches, answering them as stored. Who may: server/write.ts.
import type { EndpointHttpContext } from '@markless/router';
import { bodyOf, json, withSale } from '../../server/http.ts';
import { updateRows } from '../../server/write.ts';

export default function update(ctx: EndpointHttpContext<{ resource: string }>) {
	return withSale(ctx, async (sale, db) => json(await updateRows(db, ctx.params.resource, ctx.url.searchParams, await bodyOf(ctx.request), sale)));
}
