// The deals board's Categories filter (DealList.tsx: an AutocompleteArrayInput on `categories@ov`, placeholder
// "Categories"): the chosen categories as badges, the others listed as typed; each change sends `filterset`
// {key: 'categories@ov', value} with the value as the original's `parse` writes it (`{"a","b"}`, none when empty).
import { state } from '@markless/core';
import { drawChips, drawChoices } from '../../lib/contacts-input-render.ts';
import type { Labeled } from '../../lib/config.ts';

const HIDDEN_LABEL = 'position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;';

function chipsOf(choices: Labeled[], values: string[]) {
	return values.map((v) => ({ id: v, name: choices.find((c) => c.value === v)?.label ?? v }));
}
function others(choices: Labeled[], values: string[], query: string) {
	return choices.filter((c) => !values.includes(c.value) && c.label.toLowerCase().includes(query.toLowerCase())).map((c) => ({ id: c.value, name: c.label }));
}
const tell = (el: HTMLElement, values: string[]) =>
	el.dispatchEvent(new CustomEvent('filterset', { bubbles: true, detail: { key: 'categories@ov', value: values.length ? `{${values.map((v) => `"${v}"`).join(',')}}` : undefined } }));

export function FilterCategories({ choices, selected }: { choices: Labeled[]; selected: string[] }) @{
	let values = state<string[]>(selected);
	let chips = state(chipsOf(choices, selected));
	let view = state<{ open: boolean; options: { id: string; name: string }[] }>({ open: false, options: [] });
	let query = state('');
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[cmdk-item]');
		if (!item?.dataset.id) return;
		values = [...values, item.dataset.id];
		chips = chipsOf(choices, values);
		view = { open: false, options: [] };
		tell(item, values);
	};
	const unpick = (event: MouseEvent) => {
		const button = (event.target as HTMLElement).closest<HTMLElement>('[data-remove]');
		if (!button) return;
		event.preventDefault();
		values = values.filter((v) => v !== button.dataset.remove);
		chips = chipsOf(choices, values);
		tell(button, values);
	};

	<div data-slot="form-item" class="grid gap-2" role="group">
		<div tabindex="-1" data-slot="form-control" class="flex size-full flex-col rounded-xl! p-1 text-popover-foreground overflow-visible bg-transparent" aria-invalid="false" cmdk-root="">
			<label cmdk-label="" for="deals-filter-categories" style={HIDDEN_LABEL}></label>
			<div class="group rounded-md bg-transparent dark:bg-input/30 border border-input px-3 py-1.75 text-sm transition-all ring-offset-background focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]">
				<div class="flex flex-wrap gap-1">
					<span style="display: contents;" attach={drawChips(chips, 0)} onClick={unpick}></span>
					<input id="deals-filter-categories" placeholder="Categories" class="ml-2 flex-1 bg-transparent outline-none placeholder:text-muted-foreground" cmdk-input="" autocomplete="off" autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" value={query} onInput={(event: InputEvent) => {
						query = (event.target as HTMLInputElement).value;
						view = { open: true, options: others(choices, values, query) };
					}} onFocus={() => (view = { open: true, options: others(choices, values, query) })} onBlur={() => setTimeout(() => (view = { open: false, options: [] }), 200)} />
				</div>
			</div>
			<div class="relative">
				<div data-slot="command-list" class="no-scrollbar max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto outline-none" cmdk-list="" role="listbox" tabindex="-1" aria-label="Suggestions">
					<div cmdk-list-sizer="" attach={drawChoices(view, 0)} onMouseDown={(event: MouseEvent) => event.preventDefault()} onClick={pick}></div>
				</div>
			</div>
		</div>
	</div>
}
