// The kit's AutocompleteArrayInput over fixed choices (deal categories): badges for the chosen values, the other
// choices matching the typed text under the input. The values go to a hidden input `name`, comma separated.
// Options and badges are drawn by behaviours (lib/contacts-input-render.ts, LOG M11).
import { state } from '@markless/core';
import { drawChips, drawChoices } from '../lib/contacts-input-render.ts';
import type { Labeled } from '../lib/config.ts';
import { formLabel } from '../lib/ui.ts';

const HIDDEN_LABEL = 'position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;';
interface Item {
	readonly id: string;
	readonly name: string;
}
function itemsOf(choices: Labeled[], values: string[]): Item[] {
	return values.map((v) => ({ id: v, name: choices.find((c) => c.value === v)?.label ?? v }));
}
function others(choices: Labeled[], values: string[], query: string): Item[] {
	return choices.filter((c) => !values.includes(c.value) && c.label.toLowerCase().includes(query.toLowerCase())).map((c) => ({ id: c.value, name: c.label }));
}
function joined(values: string[]): string {
	return values.join(',');
}

export function ChoicesInput({ id, name, text, choices, initial }: { id: string; name: string; text: string; choices: Labeled[]; initial: string[] }) @{
	let values = state<string[]>(initial);
	let view = state<{ open: boolean; options: Item[] }>({ open: false, options: [] });
	let query = state('');
	let chips = state<Item[]>(itemsOf(choices, initial));
	const redraw = (open: boolean) => {
		chips = itemsOf(choices, values);
		view = { open, options: others(choices, values, query) };
	};
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[cmdk-item]');
		if (!item?.dataset.id) return;
		values = [...values, item.dataset.id];
		query = '';
		redraw(true);
	};
	const unpick = (event: MouseEvent) => {
		const button = (event.target as HTMLElement).closest<HTMLElement>('[data-remove]');
		if (!button) return;
		event.preventDefault();
		values = values.filter((v) => v !== button.dataset.remove);
		redraw(view.open);
	};

	<div data-slot="form-item" class="grid gap-2" role="group">
		<label data-slot="form-label" class={formLabel()} data-error="false" for={`${id}-root`}><span>{text}</span></label>
		<div tabindex="-1" data-slot="form-control" class="flex size-full flex-col rounded-xl! p-1 text-popover-foreground overflow-visible bg-transparent" id={`${id}-root`} aria-invalid="false" cmdk-root="">
			<label cmdk-label="" for={`${id}-input`} style={HIDDEN_LABEL}></label>
			<div class="group rounded-md bg-transparent dark:bg-input/30 border border-input px-3 py-1.75 text-sm transition-all ring-offset-background focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]">
				<div class="flex flex-wrap gap-1">
					<span style="display: contents;" attach={drawChips(chips, 0)} onClick={unpick}></span>
					<input id={`${id}-input`} placeholder="Search" class="ml-2 flex-1 bg-transparent outline-none placeholder:text-muted-foreground" cmdk-input="" autocomplete="off" autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" value={query} onInput={(event: InputEvent) => {
						query = (event.target as HTMLInputElement).value;
						redraw(true);
					}} onFocus={() => redraw(true)} onBlur={() => setTimeout(() => redraw(false), 200)} />
				</div>
			</div>
			<div class="relative">
				<div data-slot="command-list" class="no-scrollbar max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto outline-none" cmdk-list="" role="listbox" tabindex="-1" aria-label="Suggestions">
					<div cmdk-list-sizer="" attach={drawChoices(view, 0)} onMouseDown={(event: MouseEvent) => event.preventDefault()} onClick={pick}></div>
				</div>
			</div>
			<input type="hidden" name={name} value={joined(values)} />
		</div>
	</div>
}
