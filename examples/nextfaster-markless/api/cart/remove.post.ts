import type { EndpointHttpContext } from '@markless/router';
import { answer } from '../../server/answer.ts';
import { cartCookie, countCart, readCart } from '../../server/cart.ts';

export default async function remove({ request }: EndpointHttpContext) {
	const slug = (await request.formData()).get('productSlug');
	const items = readCart(request);
	const next = items.filter((item) => item.productSlug !== slug);
	return answer(
		request,
		{ count: countCart(next) },
		next.length < items.length ? [cartCookie(next)] : [],
	);
}
