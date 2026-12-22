import { computed, state } from '@markless/core';
import { LoginForm } from '../components/login-form.tsrx';
import { Shell } from '../components/shell.tsrx';
import { countAfterChanges, removeFromCart } from '../lib/api.ts';
import { pictureSet, pictureSrc } from '../lib/pictures.ts';
import { visitor } from '../lib/visitor.tsrx';
import { readOrder } from '../lib/order.ts';

export default function OrderPage() @{
	const me = visitor();
	let asked = state(0);
	const order = computed(async () => readOrder(asked));

	<Shell path="/order" words="">
		{/* A change sent from the page before this one is answered after this cart was read, and Markless reads again only what the
		page that sent it shows (nextfaster-LOG, finding 6). */}
		<main class="min-h-screen sm:p-4" attach={() => void countAfterChanges().then((count) => count !== undefined && count !== order.count && asked++)}>
			<div class="container mx-auto p-1 sm:p-3">
				<div class="flex items-center justify-between border-b border-gray-200">
					<h1 class="text-2xl text-accent1">Order</h1>
				</div>
				<div class="flex grid-cols-3 flex-col gap-8 pt-4 lg:grid">
					<div class="col-span-2">
						@try {
							<div>
								@if (order.lines.length > 0) {
									<div class="pb-4">
										<p class="font-semibold text-accent1">Delivers in 2-4 weeks</p>
										<p class="text-sm text-gray-500">Need this sooner?</p>
									</div>
								}
								<div class="flex flex-col space-y-10">
									@for (const line of order.lines; key line.slug) {
										<div class="flex flex-row items-center justify-between border-t border-gray-200 pt-4">
											<a href={line.href}>
												<div class="flex flex-row space-x-2">
													<div class="flex h-24 w-24 items-center justify-center bg-gray-100">
														<img loading="eager" decoding="sync" alt="Product" width="256" height="256" src={pictureSrc(line.image_url, 256)} srcset={pictureSet(line.image_url, 256)} />
													</div>
													<div class="max-w-[100px] flex-grow sm:max-w-full">
														<h2 class="font-semibold">{line.name}</h2>
														<p class="text-sm md:text-base">{line.description}</p>
													</div>
												</div>
											</a>
											<div class="flex items-center justify-center md:space-x-10">
												<div class="flex flex-col-reverse md:flex-row md:gap-4">
													<p>{line.quantity}</p>
													<div class="flex md:block">
														<div class="min-w-8 text-sm md:min-w-24 md:text-base"><p>${line.price} each</p></div>
													</div>
													<div class="min-w-24"><p class="font-semibold">${line.cost}</p></div>
												</div>
												<form
													method="post"
													action="/api/cart/remove"
													onSubmit={async (event) => {
														event.preventDefault();
														await removeFromCart(line.slug);
													}}
												>
													<button type="submit" aria-label={`Remove ${line.name}`}>
														<input type="hidden" name="productSlug" value={line.slug} />
														<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="h-6 w-6"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>
													</button>
												</form>
											</div>
										</div>
									} @empty {
										<p>No items in cart</p>
									}
								</div>
							</div>
						} @catch (error) {
							<p>{error.message}</p>
						}
					</div>
					<div class="space-y-4">
						<div class="rounded bg-gray-100 p-4">
							@try {
								<p class="font-semibold">{'Merchandise '}<span> ${order.total}</span></p>
							} @catch {
								<p class="font-semibold">Merchandise</p>
							}
							<p class="text-sm text-gray-500">Applicable shipping and tax will be added.</p>
						</div>
						@if (me.status === 'guest') {
							<div class="space-y-4">
								<p class="font-semibold text-accent1">Log in to place an order</p>
								<LoginForm />
							</div>
						}
					</div>
				</div>
			</div>
		</main>
	</Shell>
}
