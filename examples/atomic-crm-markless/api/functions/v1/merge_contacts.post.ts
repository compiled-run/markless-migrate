// POST /api/functions/v1/merge_contacts {loserId, winnerId}: the original's edge function.
import type { EndpointHttpContext } from '@markless/router';
import { mergeContacts } from '../../../server/functions.ts';
import { bodyOf, json, withSale } from '../../../server/http.ts';

export default function merge(ctx: EndpointHttpContext) {
	return withSale(ctx, async (sale, db) => {
		const { loserId, winnerId } = await bodyOf(ctx.request);
		if (!loserId || !winnerId) return json({ message: 'Missing loserId or winnerId' }, { status: 400 });
		try {
			return json(await mergeContacts(db, Number(loserId), Number(winnerId), sale));
		} catch (error) {
			return json({ message: `Failed to merge contacts: ${(error as Error).message}` }, { status: 500 });
		}
	});
}
