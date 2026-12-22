import { state } from '@markless/core';
import { addToCart } from '../lib/api.ts';
import { visitor } from '../lib/visitor.tsrx';

export function AddToCart({ slug }: { readonly slug: string }) @{
	const me = visitor();
	let sending = state(0);
	let message = state('');

	<form
		class="flex flex-col gap-2"
		method="post"
		action="/api/cart/add"
		onSubmit={(event) => {
			event.preventDefault();
			sending++;
			// Not returned: Markless drops a second press while a returned promise is still sending the same form, and here two presses add two.
			void addToCart(slug)
				.then(
					(added) => {
						me.counted(added.count);
						message = added.message;
					},
					() => {
						message = 'Could not add this. Please try again.';
					},
				)
				.finally(() => sending--);
		}}
	>
		<input type="hidden" name="productSlug" value={slug} />
		<button type="submit" class="max-w-[150px] rounded-[2px] bg-accent1 px-5 py-1 text-sm font-semibold text-white">Add to cart</button>
		@if (sending > 0) {
			<p>Adding to cart...</p>
		} @else if (message) {
			<p>{message}</p>
		}
	</form>
}
