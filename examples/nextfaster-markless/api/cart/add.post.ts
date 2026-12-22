import type { EndpointHttpContext } from '@markless/router';
import { answer } from '../../server/answer.ts';
import { addToCart, cartCookie, countCart, productExists, readCart } from '../../server/cart.ts';

// A browser keeps a cookie of 4096 bytes at most and drops a longer one without a word.
const ROOM = 4000;

export default async function add({ request }: EndpointHttpContext) {
	const form = await request.formData();
	const slug = form.get('productSlug');
	const quantity = Number(form.get('quantity') ?? 1);
	const items = readCart(request);
	if (
		typeof slug !== 'string' ||
		!Number.isInteger(quantity) ||
		quantity < 1 ||
		quantity > 99 ||
		!(await productExists(slug))
	)
		return answer(request, { message: 'No such product', count: countCart(items) }, [], 422);
	const next = addToCart(items, slug, quantity);
	const saved = cartCookie(next);
	if (saved.length > ROOM)
		return answer(request, { message: 'Your cart is full', count: countCart(items) }, [], 409);
	return answer(request, { message: 'Item added to cart', count: countCart(next) }, [saved]);
}
