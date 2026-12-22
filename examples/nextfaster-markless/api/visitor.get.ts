import type { EndpointHttpContext } from '@markless/router';
import { countCart, readCart } from '../server/cart.ts';
import { signedInName } from '../server/session.ts';

/** What the header shows of this visitor alone. It is the only place a shared page gets it from. */
export default async function visitor({ request }: EndpointHttpContext) {
	return Response.json(
		{ name: await signedInName(request), count: countCart(readCart(request)) },
		{ headers: { 'cache-control': 'private, no-store', vary: 'cookie' } },
	);
}
