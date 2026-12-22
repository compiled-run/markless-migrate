import { computed, element, state } from '@markless/core';
import { navigate } from '@markless/router';
import { find } from '../lib/api.ts';
import { pictureSet, pictureSrc } from '../lib/pictures.ts';
import { searching } from '../lib/searching.tsrx';

/** `words`: what the page puts in the box; left out on a product's page, where the box keeps what it had. */
export function Search({ path, words }: { readonly path: string; readonly words?: string }) @{
	const kept = searching();
	const field = element<HTMLInputElement>();
	const box = element<HTMLDivElement>();
	let open = state(false);
	let asked = state('');
	let marked = state(-1);
	const text = computed(() => (kept.at === path || words === undefined ? kept.text : words));
	const results = computed(async ({ signal }) => {
		const term = asked;
		return { term, items: term ? await find(term, signal) : [] };
	});

	<div
		class="font-sans"
		el={box}
		attach={() => {
			// A product opened from here keeps these words in the box.
			if (words !== undefined && kept.at !== location.pathname) kept.write(words, location.pathname);
			const outside = (event: MouseEvent) => {
				if (box?.contains(event.target as Node)) return;
				open = false;
				field?.blur();
			};
			document.addEventListener('mousedown', outside);
			return () => document.removeEventListener('mousedown', outside);
		}}
	>
		<div class="relative flex-grow">
				<div class="relative">
					<input
						el={field}
						type="text"
						autocapitalize="off"
						autocorrect="off"
						placeholder="Search..."
						value={text}
						class="flex h-9 w-full border border-gray-500 bg-transparent px-3 py-1 text-sm outline-none pr-12 font-sans font-medium sm:w-[300px] md:w-[375px]"
						onInput={(event) => {
							const typed = event.currentTarget.value;
							kept.write(typed, location.pathname);
							asked = typed;
							open = typed.length > 0;
							marked = -1;
						}}
						onKeyDown={(event) => {
							const { items } = results;
							if (event.key === 'ArrowDown') marked = marked < items.length - 1 ? marked + 1 : 0;
							else if (event.key === 'ArrowUp') marked = marked > 0 ? marked - 1 : items.length - 1;
							else if (event.key === 'Enter' && items[marked]) {
								const { href, name } = items[marked]!;
								kept.write(name, href);
								open = false;
								field?.blur();
								void navigate(href);
							}
						}}
					/>
					<svg
						xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
						class={open ? 'absolute right-7 top-2 h-5 w-5 text-muted-foreground' : 'absolute right-7 top-2 h-5 w-5 text-muted-foreground hidden'}
						onClick={() => {
							kept.write('', location.pathname);
							asked = '';
							open = false;
						}}
					><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>
					<div class="absolute z-10 w-full border border-gray-200 bg-white shadow-lg" hidden={!open}>
						<div class="relative h-[300px] overflow-y-auto overflow-x-hidden">
							@try {
							<>
							<div hidden={results.items.length === 0}>
								@for (const item of results.items; index i; key item.slug) {
									<a
										href={item.href}
										class={i === marked ? 'flex cursor-pointer items-center p-2 bg-gray-100' : 'flex cursor-pointer items-center p-2'}
										onMouseEnter={() => (marked = i)}
										onClick={() => {
											kept.write(item.name, item.href);
											open = false;
											field?.blur();
										}}
									>
										<img loading="eager" decoding="sync" alt="" class="h-10 w-10 pr-2" width="40" height="40" src={pictureSrc(item.image_url, 48)} srcset={pictureSet(item.image_url, 48)} />
										<span class="text-sm">{item.name}</span>
									</a>
								}
							</div>
							<div class={results.items.length === 0 ? 'flex h-full items-center justify-center' : 'hidden'}>
								<p class="text-sm text-gray-500">{results.term === asked ? 'No results found' : 'Loading...'}</p>
							</div>
							</>
							} @catch {
								<p class="text-sm text-gray-500">Search is not available.</p>
							}
						</div>
					</div>
				</div>
		</div>
	</div>
}
