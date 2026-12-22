import { computed } from '@markless/core';
import { Shell } from '../components/shell.tsrx';
import { signedInName } from '../server/session.ts';

export default function OrderHistoryPage() @{
	const member = computed(async () => (await signedInName()) !== null);

	<Shell path="/order-history" words="">
		<main class="min-h-screen p-4">
			<h1 class="w-full border-b-2 border-accent1 text-left text-2xl text-accent1">Order History</h1>
			<div class="mx-auto flex max-w-md flex-col gap-4 text-black">
				@try {
					@if (member) {
						<div class="border-t border-gray-200 pt-4">
							<table class="w-full">
								<thead>
									<tr class="text-left text-sm font-medium text-gray-500">
										<th class="w-1/2 pb-2">Product</th>
										<th class="w-1/4 pb-2">Last Order Date</th>
										<th class="w-1/4 pb-2">Purchase Order</th>
									</tr>
								</thead>
								<tbody>
									<tr>
										<td colspan="3" class="py-8 text-center text-gray-500">You have no previous orders.<br />When you place an order, it will appear here.</td>
									</tr>
								</tbody>
							</table>
						</div>
					} @else {
						<p class="font-semibold text-black">Log in to view order history</p>
					}
				} @catch {
					<p>Error</p>
				}
			</div>
		</main>
	</Shell>
}
