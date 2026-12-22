import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Shop } from '../../../components/shop.tsrx';
import { pictureSet, pictureSrc } from '../../../lib/pictures.ts';
import { loadCategory } from '../../../server/catalogue.ts';

export default function CategoryPage({ params, http }: PageProps<{ category: string }>) @{
	const category = computed(async () => loadCategory(params.category));
	if (category === null) http.response.status = 404;

	<Shop path={`/products/${params.category}`}>
		@try {
			@if (category === null) {
				<div>404 - Not Found</div>
			} @else {
				<div class="container p-4">
					{/* One expression: Markless drops the second of two in one text here (nextfaster-LOG, finding 1). */}
					<h1 class="mb-2 border-b-2 text-sm font-bold">{`${category.products} ${category.products === 1 ? 'Product' : 'Products'}`}</h1>
					<div class="space-y-4">
						@for (const shelf of category.subcollections; key shelf.id) {
							<div>
								<h2 class="mb-2 border-b-2 text-lg font-semibold">{shelf.name}</h2>
								<div class="flex flex-row flex-wrap gap-2">
									@for (const subcategory of shelf.subcategories; key subcategory.slug) {
										<a class="group flex h-full w-full flex-row gap-2 border px-4 py-2 hover:bg-gray-100 sm:w-[200px]" href={`/products/${params.category}/${subcategory.slug}`}>
											<div class="py-2">
												<img
													loading="eager"
													decoding="sync"
													alt={`A small picture of ${subcategory.name}`}
													width="48"
													height="48"
													class="h-12 w-12 flex-shrink-0 object-cover"
													src={pictureSrc(subcategory.image_url, 48)}
													srcset={pictureSet(subcategory.image_url, 48)}
												/>
											</div>
											<div class="flex h-16 flex-grow flex-col items-start py-2">
												<div class="text-sm font-medium text-gray-700 group-hover:underline">{subcategory.name}</div>
											</div>
										</a>
									}
								</div>
							</div>
						}
					</div>
				</div>
			}
		} @catch {
			<div>Error</div>
		}
	</Shop>
}
