// admin/autocomplete-input.tsx over contacts_summary with misc/ContactOption.tsx: one required contact, picked from a
// searchable list in a popover; the chosen contact's id goes to a hidden input `name`. The options and the chosen
// contact are drawn by behaviours (lib/contacts-input-render.ts, LOG M11).
import { state } from '@markless/core';
import { ChevronsUpDownIcon } from './icons.tsrx';
import { placePopup } from '../lib/behaviors.ts';
import { contactChoice, drawChosen, drawMergeOptions, type ContactChoice } from '../lib/contacts-input-render.ts';
import { getList } from '../lib/data.ts';
import { button, command, formLabel, input } from '../lib/ui.ts';

const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';

export function ContactPicker({ id, name, text }: { id: string; name: string; text: string }) @{
	let chosen = state<ContactChoice | null>(null);
	let error = state(false);
	let picker = state<{ open: boolean; options: ContactChoice[]; query: string }>({ open: false, options: [], query: '' });
	const close = () => {
		picker = { ...picker, open: false };
		document.getElementById(`${id}-trigger`)?.focus();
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

	<div data-slot="form-item" class="grid gap-2" role="group" data-contact-picker={id} onPickerreset={() => {
		chosen = null;
		error = false;
	}} onPickererror={() => (error = true)}>
		<label data-slot="form-label" class={formLabel()} data-error={error ? 'true' : 'false'} id={`${id}-label`} for={`${id}-trigger`}><span>{text}<span aria-hidden="true">{'\u2009*'}</span></span></label>
		<div class="relative">
			<button type="button" tabindex="0" data-slot="form-control" id={`${id}-trigger`} role="combobox" aria-expanded={picker.open ? 'true' : 'false'} aria-labelledby={`${id}-label`} aria-haspopup="dialog" aria-invalid={error ? 'true' : 'false'} class={button('outline', 'default', TRIGGER)} onClick={() => {
				if (picker.open) picker = { ...picker, open: false };
				else {
					void search('');
					placePopup(`${id}-trigger`, `${id}-pos`, 'bottom', 'start');
					requestAnimationFrame(() => (document.getElementById(`${id}-search`) as HTMLInputElement | null)?.focus());
				}
			}}>
				<div class="min-w-0 flex flex-1 items-center gap-2 overflow-hidden text-left" attach={drawChosen(chosen, 0)}></div>
				<ChevronsUpDownIcon cls="ml-2 h-4 w-4 shrink-0 opacity-50" />
			</button>
			<input type="hidden" name={name} value={chosen === null ? '' : String(chosen.id)} />
		</div>
		<p class="text-sm text-destructive" hidden={!error}>Required</p>
		<div data-base-ui-portal="" hidden={!picker.open}>
			<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={close}></div>
			<div role="presentation" class="isolate z-50 outline-none" id={`${id}-pos`}>
				<div role="dialog" tabindex="-1" data-slot="popover-content" class="z-50 flex w-(--anchor-width) origin-(--transform-origin) flex-col gap-4 rounded-md bg-popover p-0 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden" onKeyDown={(event: KeyboardEvent) => {
					if (event.key !== 'Escape') return;
					event.stopPropagation();
					close();
				}}>
					<div data-slot="command" class={command.root}>
						<div data-slot="command-input-wrapper" class="p-1 pb-0">
							<input id={`${id}-search`} data-slot="command-input" class={input('h-8')} placeholder="Search..." autocomplete="off" value={picker.query} onInput={(event: InputEvent) => void search((event.target as HTMLInputElement).value)} />
						</div>
						<div data-slot="command-list" role="listbox" class={command.list} attach={drawMergeOptions(picker, 0)} onClick={pick}></div>
					</div>
				</div>
			</div>
		</div>
	</div>
}
