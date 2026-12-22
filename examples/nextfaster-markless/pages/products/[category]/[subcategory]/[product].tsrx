import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { AddToCart } from '../../../../components/add-to-cart.tsrx';
import { ProductCard } from '../../../../components/product-card.tsrx';
import { Shop } from '../../../../components/shop.tsrx';
import { fetchAhead } from '../../../../lib/ahead.ts';
import { pictureSet, pictureSrc } from '../../../../lib/pictures.ts';
import { loadProduct } from '../../../../server/catalogue.ts';

export default function ProductPage({ params, http }: PageProps<{ category: string; subcategory: string; product: string }>) @{
	const page = computed(async () => loadProduct(params.product, params.subcategory));
	if (page === null) http.response.status = 404;

	<Shop path={`/products/${params.category}/${params.subcategory}/${params.product}`} words={undefined}>
		@try {
			@if (page === null) {
				<div>404 - Not Found</div>
			} @else {
				<div class="container p-4">
					<h1 class="border-t-2 pt-1 text-xl font-bold text-accent1">{page.product.name}</h1>
					<div class="flex flex-col gap-2">
						<div class="flex flex-row gap-2">
							<img
								loading="eager"
								decoding="sync"
								alt={`A small picture of ${page.product.name}`}
								height="256"
								width="256"
								class="h-56 w-56 flex-shrink-0 border-2 md:h-64 md:w-64"
								src={pictureSrc(page.product.image_url, 256)}
								srcset={pictureSet(page.product.image_url, 256)}
							/>
							<p class="flex-grow text-base">{page.product.description}</p>
						</div>
						<p class="text-xl font-bold">${page.product.price}</p>
						<AddToCart slug={params.product} />
					</div>
					<div class="pt-8">
						@if (page.related.length > 0) {
							<h2 class="text-lg font-bold text-accent1">Explore more products</h2>
						}
						<div class="flex flex-row flex-wrap gap-2" attach={(cards) => fetchAhead(cards)}>
							@for (const product of page.related; key product.slug) {
								<ProductCard product={product} shelf={`/products/${params.category}/${params.subcategory}`} loading="lazy" />
							}
						</div>
					</div>
				</div>
			}
		} @catch {
			<div>Error</div>
		}
	</Shop>
}
