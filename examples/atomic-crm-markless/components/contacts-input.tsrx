// acrm/contacts/AutocompleteContactInput.tsx: several contacts picked from contacts_summary as the user types, shown
// as badges; "Create <text>" opens the contact sheet (components/contact-sheet.tsrx) prefilled from the text and the
// form's company, and the contact it creates is added here (event `contactadd`). The ids go to a hidden input
// `name`, comma separated. Options and badges are drawn by behaviours (lib/contacts-input-render.ts, LOG M11).
import { state } from '@markless/core';
import { closestHome } from '../lib/popups.ts';
import { getList, type Row } from '../lib/data.ts';
import { firstAhead, firstRows } from '../lib/first-rows.ts';
import { contactPosition } from '../lib/deals.ts';
import { cancelDebounce, debounce } from '../lib/debounce.ts';
import { drawChips, drawOptions, type ContactChoice } from '../lib/contacts-input-render.ts';
import { formLabel } from '../lib/ui.ts';

const HIDDEN_LABEL = 'position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;';
const choice = (c: Row): ContactChoice => ({
	id: c.id,
	name: `${c.first_name ?? ''} ${c.last_name ?? ''}`,
	first: String(c.first_name ?? '').charAt(0).toUpperCase(),
	last: String(c.last_name ?? '').charAt(0).toUpperCase(),
	avatar: (c.avatar?.src as string | undefined) ?? null,
	position: contactPosition(c),
});

function idsOf(list: ContactChoice[]): string {
	return list.map((c) => c.id).join(',');
}

export function ContactsInput({ id, name, text, initial }: { id: string; name: string; text: string; initial: ContactChoice[] }) @{
	let chosen = state<ContactChoice[]>(initial);
	let view = state<{ open: boolean; options: ContactChoice[]; query: string }>({ open: false, options: [], query: '' });
	const load = async (q: string, open: boolean) => {
		view = { ...view, open, query: q };
		const found = q ? await getList('contacts_summary', { filter: { q }, sort: { field: 'id', order: 'DESC' }, pagination: { page: 1, perPage: 25 } }) : await firstRows('contacts_summary');
		// An answer to what was asked before, or to a list closed meanwhile, does not open it again.
		if (q !== view.query) return;
		const taken = new Set(chosen.map((c) => c.id));
		view = { open: view.open, options: found.data.filter((c) => !taken.has(c.id)).map(choice), query: q };
	};
	const typed = (event: InputEvent) => {
		const q = (event.target as HTMLInputElement).value;
		view = { ...view, open: true, query: q };
		debounce(`${id}-contacts`, 250, () => void load(q, true));
	};
	const add = (c: ContactChoice) => {
		view = { ...view, query: '' };
		chosen = [...chosen.filter((x) => x.id !== c.id), c];
		const box = document.getElementById(`${id}-input`) as HTMLInputElement | null;
		if (box) box.value = '';
		void load('', view.open);
	};
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[cmdk-item]');
		if (!item) return;
		// A search still waiting for the typing to stop would open the list again.
		cancelDebounce(`${id}-contacts`);
		if (item.dataset.create !== undefined) {
			const form = closestHome(item, 'form') as HTMLFormElement | null;
			const company = (form?.elements.namedItem('company_id') as HTMLInputElement | null)?.value ?? '';
			const sheet = document.querySelector('[data-contact-sheet]');
			view = { ...view, open: false };
			sheet?.dispatchEvent(new CustomEvent('opencontactsheet', { detail: { name: view.query, companyId: company ? Number(company) : null, target: id } }));
			return;
		}
		const c = view.options.find((o) => String(o.id) === item.dataset.id);
		if (c) add(c);
	};
	const unpick = (event: MouseEvent) => {
		const button = (event.target as HTMLElement).closest<HTMLElement>('[data-remove]');
		if (!button) return;
		event.preventDefault();
		chosen = chosen.filter((c) => String(c.id) !== button.dataset.remove);
	};

	<div data-slot="form-item" class="grid gap-2" role="group" data-contacts-input={id} data-first="contacts_summary:25" attach={firstAhead} onContactadd={(event: Event) => add((event as CustomEvent<ContactChoice>).detail)}>
		<label data-slot="form-label" class={formLabel()} data-error="false" for={`${id}-root`}><span>{text}</span></label>
		<div tabindex="-1" data-slot="form-control" class="flex size-full flex-col rounded-xl! p-1 text-popover-foreground overflow-visible bg-transparent" id={`${id}-root`} aria-invalid="false" cmdk-root="">
			<label cmdk-label="" for={`${id}-input`} style={HIDDEN_LABEL}></label>
			<div class="group rounded-md bg-transparent dark:bg-input/30 border border-input px-3 py-1.75 text-sm transition-all ring-offset-background focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]">
				<div class="flex flex-wrap gap-1">
					<span style="display: contents;" attach={drawChips(chosen, 0)} onClick={unpick}></span>
					<input id={`${id}-input`} placeholder="Search" class="ml-2 flex-1 bg-transparent outline-none placeholder:text-muted-foreground" cmdk-input="" autocomplete="off" autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" onInput={typed} onFocus={() => void load(view.query, true)} onBlur={() => setTimeout(() => (view = { ...view, open: false }), 200)} />
				</div>
			</div>
			<div class="relative">
				<div data-slot="command-list" class="no-scrollbar max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto outline-none" cmdk-list="" role="listbox" tabindex="-1" aria-label="Suggestions">
					<div cmdk-list-sizer="" attach={drawOptions(view, 0)} onMouseDown={(event: MouseEvent) => event.preventDefault()} onClick={pick}></div>
				</div>
			</div>
			<input type="hidden" name={name} value={idsOf(chosen)} />
		</div>
	</div>
}
