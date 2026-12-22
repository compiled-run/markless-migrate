// admin/autocomplete-input.tsx over contacts_summary with misc/ContactOption.tsx: one required contact, picked from a
// searchable list in a popover; the chosen contact's id goes to a hidden input `name`. The options and the chosen
// contact are drawn by behaviours (lib/contacts-input-render.ts, LOG M11).
import { state } from '@markless/core';
import { ChevronsUpDownIcon, SearchIcon } from './icons.tsrx';
import { focusSoon } from '../lib/popups.ts';
import { placePopup } from '../lib/behaviors.ts';
import { contactChoice, drawChosen, drawMergeOptions, type ContactChoice } from '../lib/contacts-input-render.ts';
import { getList } from '../lib/data.ts';
import { button, command, formLabel } from '../lib/ui.ts';

const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';

export function ContactPicker({ id, name, text }: { id: string; name: string; text: string }) @{
	// State, not the prop: where the browser draws the popup, a prop made of others is not there (LOG M28).
	let key = state(id);
	let chosen = state<ContactChoice | null>(null);
	let error = state(false);
	let picker = state<{ open: boolean; options: ContactChoice[]; query: string }>({ open: false, options: [], query: '' });
	const close = () => {
		picker = { ...picker, open: false };
		document.getElementById(`${key}-trigger`)?.focus();
	};
	const search = async (q: string) => {
		picker = { ...picker, open: true, query: q };
		const found = await getList('contacts_summary', { filter: q ? { q } : {}, sort: { field: 'id', order: 'DESC' }, pagination: { page: 1, perPage: 25 } });
		if (q !== picker.query) return;
		picker = { ...picker, options: found.data.map(contactChoice) };
	};
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[cmdk-item]');
		const c = picker.options.find((o) => String(o.id) === item?.dataset.id);
		if (!c) return;
		chosen = c;
		error = false;
		close();
	};

	<div data-slot="form-item" class="grid gap-2" role="group" data-contact-picker={id} onPickererror={() => (error = true)}>
		<label data-slot="form-label" class={formLabel()} data-error={error ? 'true' : 'false'} id={`${id}-label`} for={`${id}-trigger`}><span>{text}<span aria-hidden="true">{'\u2009*'}</span></span></label>
		<div class="relative">
			<button type="button" tabindex="0" data-slot="form-control" id={`${id}-trigger`} role="combobox" aria-expanded={picker.open ? 'true' : 'false'} aria-labelledby={`${id}-label`} aria-haspopup="dialog" aria-invalid={error ? 'true' : 'false'} class={button('outline', 'default', TRIGGER)} onClick={() => {
				if (picker.open) picker = { ...picker, open: false };
				else {
					void search('');
					placePopup(`${key}-trigger`, `${key}-pos`, 'bottom', 'start');
					focusSoon(`#${key}-search`);
				}
			}}>
				<div class="min-w-0 flex flex-1 items-center gap-2 overflow-hidden text-left" attach={drawChosen(chosen, 0)}></div>
				<ChevronsUpDownIcon cls="ml-2 h-4 w-4 shrink-0 opacity-50" />
			</button>
			<input type="hidden" name={name} value={chosen === null ? '' : String(chosen.id)} />
		</div>
		@if (error) {
			<p class="text-sm text-destructive">Required</p>
		}
		@if (picker.open) {
			<div data-base-ui-portal="">
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={close}></div>
				<div role="presentation" class="isolate z-50 outline-none" id={`${key}-pos`}>
					<div role="dialog" tabindex="-1" data-open="" data-side="bottom" data-slot="popover-content" class="z-50 flex w-(--anchor-width) origin-(--transform-origin) flex-col gap-4 rounded-md bg-popover p-0 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95" onKeyDown={(event: KeyboardEvent) => {
						if (event.key !== 'Escape') return;
						event.stopPropagation();
						close();
					}}>
						<div data-slot="command" class={command.root}>
							<label cmdk-label="" for={`${key}-search`} id={`${key}-search-label`} style="position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;"></label>
							<div data-slot="command-input-wrapper" class="p-1 pb-0">
								<div data-slot="input-group" role="group" class={command.field}>
									<input id={`${key}-search`} data-slot="command-input" class={command.input} cmdk-input="" aria-labelledby={`${key}-search-label`} autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" placeholder="Search..." autocomplete="off" value={picker.query} onInput={(event: InputEvent) => void search((event.target as HTMLInputElement).value)} />
									<div role="group" data-slot="input-group-addon" data-align="inline-start" class={command.addon}>
										<SearchIcon cls="size-4 shrink-0 opacity-50" />
									</div>
								</div>
							</div>
							<div data-slot="command-list" role="listbox" tabindex="-1" aria-label="Suggestions" cmdk-list="" class={command.list} attach={drawMergeOptions(picker, 0)} onClick={pick}></div>
						</div>
					</div>
				</div>
			</div>
		}
	</div>
}
