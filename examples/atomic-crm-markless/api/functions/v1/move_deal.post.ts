// POST /api/functions/v1/move_deal {dealId, stage, at}: a card put down elsewhere on the board (the port's own).
import type { EndpointHttpContext } from '@markless/router';
import { FunctionError, moveDeal } from '../../../server/functions.ts';
import { bodyOf, json, withSale } from '../../../server/http.ts';

export default function move(ctx: EndpointHttpContext) {
	return withSale(ctx, async (sale, db) => {
		const { dealId, stage, at } = await bodyOf(ctx.request);
		if (!Number.isInteger(dealId) || typeof stage !== 'string' || !(at === null || Number.isInteger(at))) return json({ message: 'Missing dealId, stage or at' }, { status: 400 });
		try {
			return json(await moveDeal(db, dealId, stage, at, sale));
		} catch (error) {
			if (error instanceof FunctionError) return json({ message: error.message }, { status: error.status });
			throw error;
		}
	});
}
