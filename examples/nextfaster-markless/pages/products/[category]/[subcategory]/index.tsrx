import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ProductCard } from '../../../../components/product-card.tsrx';
import { Shop } from '../../../../components/shop.tsrx';
import { fetchAhead } from '../../../../lib/ahead.ts';
import { loadShelf } from '../../../../server/catalogue.ts';

export default function SubcategoryPage({ params, http }: PageProps<{ category: string; subcategory: string }>) @{
	const shelf = computed(async () => loadShelf(params.subcategory));
	if (shelf === null) http.response.status = 404;

	<Shop path={`/products/${params.category}/${params.subcategory}`} words={params.subcategory.replaceAll('-', ' ')}>
		@try {
			@if (shelf === null) {
				<div>404 - Not Found</div>
			} @else {
				<div class="container mx-auto p-4">
					@if (shelf.products.length > 0) {
						<h1 class="mb-2 border-b-2 text-sm font-bold">{`${shelf.products.length} ${shelf.products.length === 1 ? 'Product' : 'Products'}`}</h1>
					} @else {
						<p>No products for this subcategory</p>
					}
					<div class="flex flex-row flex-wrap gap-2" attach={(cards) => fetchAhead(cards)}>
						@for (const product of shelf.products; key product.slug) {
							<ProductCard product={product} shelf={`/products/${params.category}/${params.subcategory}`} loading="eager" />
						}
					</div>
				</div>
			}
		} @catch {
			<div>Error</div>
		}
	</Shop>
}
