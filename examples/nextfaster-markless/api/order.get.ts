import type { EndpointHttpContext } from '@markless/router';
import { loadOrder } from '../server/cart.ts';

export default async function order({ request }: EndpointHttpContext) {
	return Response.json(await loadOrder(request), {
		headers: { 'cache-control': 'private, no-store', vary: 'cookie' },
	});
}
