// acrm/companies/AutocompleteCompanyInput.tsx: a combobox button opening a searchable list of companies, with
// "Create <typed name>" when nothing matches exactly; the chosen company's id goes to a hidden input `name`.
// The list has a fixed number of slots, filled from each search (Markless cannot add rows in the browser, LOG M11).
import { state } from '@markless/core';
import { ChevronsUpDownIcon } from './icons.tsrx';
import { placePopup } from '../lib/behaviors.ts';
import { create, getList } from '../lib/data.ts';
import { button, command, formLabel, input } from '../lib/ui.ts';

const SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
interface Slot {
	readonly i: number;
	readonly id: number;
	readonly name: string;
	readonly shown: boolean;
}
const slotsOf = (list: { id: number; name: string }[]): Slot[] => SLOTS.map((i) => ({ i, id: list[i]?.id ?? 0, name: list[i]?.name ?? '', shown: i < list.length }));
const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';
interface Option {
	readonly id: number;
	readonly name: string;
}

export function CompanyInput({ id, name, text, initialId, initialName }: { id: string; name: string; text: string; initialId: number | null; initialName: string }) @{
	let open = state(false);
	let value = state<number | null>(initialId);
	let label = state(initialName);
	let query = state('');
	let slots = state<Slot[]>(slotsOf([]));
	let exactMatch = state(false);
	const search = async (q: string) => {
		query = q;
		const found = await getList('companies', { filter: q ? { q } : {}, sort: { field: 'name', order: 'ASC' }, pagination: { page: 1, perPage: 10 } });
		const list = found.data.map((c) => ({ id: c.id as number, name: c.name as string }));
		slots = slotsOf(list);
		exactMatch = list.some((o) => o.name.toLowerCase() === q.toLowerCase());
	};
	const choose = (o: Option) => {
		value = o.id;
		label = o.name;
		open = false;
	};
	const createNew = async () => {
		const company = await create('companies', { name: query });
		choose({ id: company.id, name: company.name });
	};

	<div data-slot="form-item" class="grid gap-2" role="group" data-company-input={id} onCompanyset={(event: Event) => {
		const d = (event as CustomEvent<Option | null>).detail;
		value = d ? d.id : null;
		label = d ? d.name : '';
	}}>
		<label data-slot="form-label" class={formLabel()} data-error="false" for={`${id}-trigger`}><span>{text}</span></label>
		<div class="relative">
			<button type="button" tabindex="0" data-slot="form-control" id={`${id}-trigger`} role="combobox" aria-expanded={open ? 'true' : 'false'} data-base-ui-click-trigger="" aria-haspopup="dialog" aria-invalid="false" class={button('outline', 'default', TRIGGER)} onClick={() => {
				open = !open;
				if (open) {
					void search('');
					placePopup(`${id}-trigger`, `${id}-pos`, 'bottom', 'start');
					requestAnimationFrame(() => (document.getElementById(`${id}-search`) as HTMLInputElement | null)?.focus());
				}
			}}>
				<div class="min-w-0 flex flex-1 items-center gap-2 overflow-hidden">
					<span class="text-muted-foreground" hidden={value !== null}>Search</span>
					<span class="truncate" hidden={value === null}>{label}</span>
				</div>
				<ChevronsUpDownIcon cls="ml-2 h-4 w-4 shrink-0 opacity-50" />
			</button>
			<input type="hidden" name={name} value={value === null ? '' : String(value)} />
		</div>
		<div data-base-ui-portal="" hidden={!open}>
			<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (open = false)}></div>
			<div role="presentation" class="isolate z-50 outline-none" id={`${id}-pos`}>
				<div role="dialog" data-slot="popover-content" class="z-50 flex w-(--anchor-width) origin-(--transform-origin) flex-col gap-4 rounded-md bg-popover p-0 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (open = false)}>
					<div data-slot="command" class={command.root}>
						<div data-slot="command-input-wrapper" class="p-1 pb-0">
							<input id={`${id}-search`} data-slot="command-input" class={input('h-8')} placeholder="Search" value={query} onInput={(event: InputEvent) => void search((event.target as HTMLInputElement).value)} />
						</div>
						<div data-slot="command-list" role="listbox" class={command.list}>
							@for (const slot of slots; key slot.i) {
								<div role="option" data-slot="command-item" class={command.item} hidden={!slot.shown} onClick={() => choose({ id: slot.id, name: slot.name })}>{slot.name}</div>
							}
							<div role="option" data-slot="command-item" class={command.item} hidden={!query || exactMatch} onClick={createNew}>{`Create ${query}`}</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
}
