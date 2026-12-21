// PATCH /api/rest/<resource>?<filter>: update every row the filter matches, answering them as stored.
import type { EndpointHttpContext } from '@markless/router';
import { bodyOf, json, withSale } from '../../server/http.ts';
import { updateRows } from '../../server/write.ts';

export default function update(ctx: EndpointHttpContext<{ resource: string }>) {
	return withSale(ctx, async (sale, db) => {
		if (ctx.params.resource === 'configuration' && !sale.administrator) return json({ code: '42501', message: 'new row violates row-level security policy for table "configuration"', details: null, hint: null }, { status: 403 });
		return json(await updateRows(db, ctx.params.resource, ctx.url.searchParams, await bodyOf(ctx.request), sale));
	});
}
