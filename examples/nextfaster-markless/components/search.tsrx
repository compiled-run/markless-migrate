import { computed, element, state } from '@markless/core';
import { navigate } from '@markless/router';
import { find, type Found } from '../lib/api.ts';
import { pictureSet, pictureSrc } from '../lib/pictures.ts';
import { searching } from '../lib/searching.tsrx';

/**
 * Search as you type. `words`: what the page puts in the box; null on a product's page, where the box keeps what it had.
 *
 * The results are plain state, not a computed(async …): beside one that is loading, `results.term === asked` keeps its old
 * answer, so "Loading..." never showed (nextfaster-LOG, finding 10).
 */
export function Search({ path, words }: { readonly path: string; readonly words: string | null }) @{
	const kept = searching();
	const field = element<HTMLInputElement>();
	const box = element<HTMLDivElement>();
	let open = state(false);
	let loading = state(false);
	let found = state<Found[]>([]);
	let marked = state(-1);
	const text = computed(() => (kept.at === path || words === null ? kept.text : words));

	<div
		class="font-sans"
		el={box}
		attach={() => {
			// A product opened from here keeps these words in the box.
			if (words !== null && kept.at !== location.pathname) kept.write(words, location.pathname);
			// The box may open with words in it; what they find is there before the first key, as in the original.
			const ready = field?.value;
			if (ready)
				void find(ready).then(
					(items) => {
						if (field?.value === ready) found = items;
					},
					() => {},
				);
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
						const opens = !open;
						open = typed.length > 0;
						marked = -1;
						loading = open && (opens || loading);
						if (!open) return void (found = []);
						// Between two answers "Loading..." is said only when the next is not there at once; else it flashes by on every key.
						const late = setTimeout(() => {
							if (field?.value === typed) loading = true;
						}, 50);
						// The last thing typed is the one shown, in whatever order the answers come.
						void find(typed).then(
							(items) => {
								clearTimeout(late);
								if (field?.value !== typed) return;
								found = items;
								loading = false;
							},
							() => {
								clearTimeout(late);
								if (field?.value === typed) loading = false;
							},
						);
					}}
					onKeyDown={(event) => {
						if (event.key === 'ArrowDown') marked = marked < found.length - 1 ? marked + 1 : 0;
						else if (event.key === 'ArrowUp') marked = marked > 0 ? marked - 1 : found.length - 1;
						else if (event.key === 'Enter' && found[marked]) {
							const { href, name } = found[marked]!;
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
						found = [];
						open = false;
					}}
				><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>
				<div class="absolute z-10 w-full border border-gray-200 bg-white shadow-lg" hidden={!open}>
					<div class="relative h-[300px] overflow-y-auto overflow-x-hidden">
						@for (const item of found; index i; key item.slug) {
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
						{/* Not the list's @empty: in a component, that shows another component's text (nextfaster-LOG, finding 11). */}
						<div class={found.length > 0 ? 'hidden' : 'flex h-full items-center justify-center'}>
							<p class="text-sm text-gray-500">{loading ? 'Loading...' : 'No results found'}</p>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
}
