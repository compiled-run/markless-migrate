import type { ProductCard as Card } from '../server/catalogue.ts';
import { pictureSet, pictureSrc } from '../lib/pictures.ts';

export function ProductCard({ product, shelf, loading }: { readonly product: Card; readonly shelf: string; readonly loading: 'eager' | 'lazy' }) @{
	<a class="group flex h-[130px] w-full flex-row border px-4 py-2 hover:bg-gray-100 sm:w-[250px]" href={`${shelf}/${product.slug}`} data-picture={pictureSet(product.image_url, 256)}>
		<div class="py-2">
			<img
				loading={loading}
				decoding="sync"
				alt={`A small picture of ${product.name}`}
				width="48"
				height="48"
				class="h-auto w-12 flex-shrink-0 object-cover"
				src={pictureSrc(product.image_url, 48)}
				srcset={pictureSet(product.image_url, 48)}
			/>
		</div>
		<div class="px-2"></div>
		<div class="h-26 flex flex-grow flex-col items-start py-2">
			<div class="text-sm font-medium text-gray-700 group-hover:underline">{product.name}</div>
			<p class="overflow-hidden text-xs">{product.description}</p>
		</div>
	</a>
}
