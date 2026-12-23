// admin/search-input.tsx in ra-core's FilterLiveForm: the search field of a list. It searches while one types, half a
// second after the last key or at once with Enter (its form's submit), and has "Clear search" once it holds something. It tells the list with
// a `listsearch` event on itself (detail: the text); the list navigates to the new address.
import { state } from '@markless/core';
import { SearchIcon } from './icons/search.tsrx';
import { XIcon } from './icons/x.tsrx';
import { cancelDebounce, debounce } from '../lib/debounce.ts';
import { typedAhead } from '../lib/list-ahead.ts';
import { button, input } from '../lib/ui.ts';

const CLEAR = 'absolute right-8 top-1/2 transform -translate-y-1/2 h-6 w-6 rounded-full p-0 text-muted-foreground';
const WAIT_MS = 500;
const tell = (el: Element, text: string) => el.closest('[data-list-search]')?.dispatchEvent(new CustomEvent('listsearch', { bubbles: true, detail: text }));

export function ListSearch({ id, q, placeholder }: { id: string; q: string; placeholder: string }) @{
	let text = state(q);
	const type = (event: Event) => {
		const el = event.target as HTMLInputElement;
		text = el.value;
		debounce('list-search', WAIT_MS, () => tell(el, el.value));
		typedAhead(el.value);
	};
	const enter = (event: KeyboardEvent) => {
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		cancelDebounce('list-search');
		const el = event.target as HTMLInputElement;
		tell(el, el.value);
	};
	const clear = (event: MouseEvent) => {
		const field = (event.target as Element).closest('[data-list-search]')!.querySelector('input')!;
		text = '';
		field.value = '';
		debounce('list-search', WAIT_MS, () => tell(field, ''));
	};

	<div class="flex flex-grow relative mt-auto" data-list-search="">
		<div data-slot="form-item" class="grid gap-2 flex-grow" role="group">
			<input id={id} data-slot="form-control" placeholder={placeholder} aria-invalid="false" class={input(text ? 'pr-16' : 'pr-8')} name="q" value={q} onInput={type} onKeyDown={enter} />
		</div>
		<SearchIcon cls="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
		@if (text) {
			<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'sm', CLEAR)} aria-label="Clear search" onClick={clear}>
				<XIcon cls="h-3 w-3" />
			</button>
		}
	</div>
}
