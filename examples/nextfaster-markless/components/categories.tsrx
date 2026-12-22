import type { CollectionWithCategories } from '../server/catalogue.ts';
import { pictureSet, pictureSrc } from '../lib/pictures.ts';

/** A collection's name over its categories. The first 15 pictures of a page load at once, as in the original. */
export function Categories({ collection, first }: { readonly collection: CollectionWithCategories; readonly first: number }) @{
	<div>
		<h2 class="text-xl font-semibold">{collection.name}</h2>
		<div class="flex flex-row flex-wrap justify-center gap-2 border-b-2 py-4 sm:justify-start">
			@for (const category of collection.categories; index i; key category.slug) {
				<a class="flex w-[125px] flex-col items-center text-center" href={`/products/${category.slug}`}>
					<img
						loading={first + i < 15 ? 'eager' : 'lazy'}
						decoding="sync"
						alt={`A small picture of ${category.name}`}
						class="mb-2 h-14 w-14 border hover:bg-accent2"
						width="48"
						height="48"
						src={pictureSrc(category.image_url, 48)}
						srcset={pictureSet(category.image_url, 48)}
					/>
					<span class="text-xs">{category.name}</span>
				</a>
			}
		</div>
	</div>
}
