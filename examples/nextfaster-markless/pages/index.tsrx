import { computed } from '@markless/core';
import { Categories } from '../components/categories.tsrx';
import { Shop } from '../components/shop.tsrx';
import { loadHome } from '../server/catalogue.ts';

export default function Home() @{
	const home = computed(async () => {
		const { products, collections } = await loadHome();
		let first = 0;
		return { products, collections: collections.map((collection) => ({ collection, first: (first += collection.categories.length) - collection.categories.length })) };
	});

	<Shop path="/">
		@try {
			<div class="w-full p-4">
				<div class="mb-2 w-full flex-grow border-b-[1px] border-accent1 text-sm font-semibold text-black">Explore {home.products} products</div>
				@for (const row of home.collections; key row.collection.slug) {
					<Categories collection={row.collection} first={row.first} />
				}
			</div>
		} @catch {
			<div>Error</div>
		}
	</Shop>
}
