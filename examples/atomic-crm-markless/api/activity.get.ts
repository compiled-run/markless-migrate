// GET /api/activity?at=2&count=10[&company=52][&phone=1]: a further page of the activity log, its lines as the page shows them
// (the port's own; the original's browser reads the log, then the records its lines name).
import type { EndpointHttpContext } from '@markless/router';
import { activityPage } from '../lib/activity.ts';
import { json, withSale } from '../server/http.ts';

const number = (value: string | null, most: number) => (/^[1-9]\d*$/.test(value ?? '') && Number(value) <= most ? Number(value) : undefined);

export default function activity(ctx: EndpointHttpContext) {
	return withSale(ctx, async (sale) => {
		const asked = ctx.url.searchParams;
		const [at, count, company] = [number(asked.get('at'), 1e6), number(asked.get('count'), 100), number(asked.get('company'), 2 ** 31)];
		if (!at || !count || (asked.has('company') && !company)) return json({ message: 'at, count or company is not a number in range' }, { status: 400 });
		return json(await activityPage(sale.id, count, company, asked.has('phone'), at));
	});
}
