// POST /api/rest/<resource>: insert, answering the rows as stored (PostgREST's `Prefer: return=representation`).
import type { EndpointHttpContext } from '@markless/router';
import { bodyOf, json, withSale } from '../../server/http.ts';
import { insertRows } from '../../server/write.ts';

export default function insert(ctx: EndpointHttpContext<{ resource: string }>) {
	return withSale(ctx, async (sale, db) => json(await insertRows(db, ctx.params.resource, await bodyOf(ctx.request), sale), { status: 201 }));
}
