import { computed, type Children } from '@markless/core';
import { listCollections } from '../server/catalogue.ts';
import { Shell } from './shell.tsrx';

/** The original's `(category-sidebar)` layout: the collections down the left, the page beside them. */
export function Shop({ path, words = '', children }: { readonly path: string; readonly words?: string | null; readonly children?: Children }) @{
	<Shell path={path} words={words}>
		<div class="flex flex-grow font-mono">
			<aside class="fixed left-0 hidden w-64 min-w-64 max-w-64 overflow-y-auto border-r p-4 md:block md:h-full">
				<h2 class="border-b border-accent1 text-sm font-semibold text-accent1">Choose a Category</h2>
				<Collections />
			</aside>
			<main class="min-h-[calc(100vh-113px)] flex-1 overflow-y-auto p-4 pt-0 md:pl-64" id="main-content">{children}</main>
		</div>
	</Shell>
}

function Collections() @{
	const collections = computed(async () => listCollections());

	@try {
		<ul class="flex flex-col items-start justify-center">
			@for (const collection of collections; key collection.slug) {
				<li class="w-full">
					<a href={`/${collection.slug}`} class="block w-full py-1 text-xs text-gray-800 hover:bg-accent2 hover:underline">{collection.name}</a>
				</li>
			}
		</ul>
	} @catch {
		<p class="text-xs">Error</p>
	}
}
