import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Categories } from '../components/categories.tsrx';
import { Shop } from '../components/shop.tsrx';
import { loadCollection } from '../server/catalogue.ts';

export default function CollectionPage({ params, http }: PageProps<{ collection: string }>) @{
	const collection = computed(async () => loadCollection(params.collection));
	if (collection === null) http.response.status = 404;

	<Shop path={`/${params.collection}`}>
		@try {
			@if (collection === null) {
				<div>404 - Not Found</div>
			} @else {
				<div class="w-full p-4">
					<Categories collection={collection} first={0} />
				</div>
			}
		} @catch {
			<div>Error</div>
		}
	</Shop>
}
