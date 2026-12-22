// acrm/companies/AutocompleteCompanyInput.tsx: a combobox button opening a searchable list of companies, with
// "Create <typed name>" when nothing matches exactly; the chosen company's id goes to a hidden input `name`.
// The options are drawn by a behaviour from each search (Markless cannot add rows in the browser, LOG M11, M13).
import { state } from '@markless/core';
import { ChevronsUpDownIcon, SearchIcon } from './icons.tsrx';
import { focusSoon } from '../lib/popups.ts';
import { placePopup } from '../lib/behaviors.ts';
import { drawCompanies, type Option } from '../lib/company-render.ts';
import { create, getList } from '../lib/data.ts';
import { button, command, formLabel } from '../lib/ui.ts';

const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';

export function CompanyInput({ id, name, text, initialId, initialName, required }: { id: string; name: string; text: string; initialId: number | null; initialName: string; required?: boolean }) @{
	// State, not the prop: where the browser draws the popup, a prop made of others is not there (LOG M28).
	let key = state(id);
	let open = state(false);
	let value = state<number | null>(initialId);
	let label = state(initialName);
	let query = state('');
	let options = state<Option[]>([]);
	let createText = state('');
	const search = async (q: string) => {
		query = q;
		const found = await getList('companies', { filter: q ? { q } : {}, sort: { field: 'name', order: 'ASC' }, pagination: { page: 1, perPage: 10 } });
		const list = found.data.map((c) => ({ id: c.id as number, name: c.name as string }));
		if (q !== query) return;
		options = list;
		createText = q && !list.some((o) => o.name.toLowerCase() === q.toLowerCase()) ? q : '';
	};
	const choose = (o: Option) => {
		value = o.id;
		label = o.name;
		open = false;
	};
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[data-slot="command-item"]');
		if (!item) return;
		if (item.dataset.create !== undefined) void createNew();
		else {
			const o = options.find((x) => String(x.id) === item.dataset.id);
			if (o) choose(o);
		}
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
		<label data-slot="form-label" class={formLabel()} data-error="false" for={`${id}-trigger`}><span>{text}@if (required) { <span aria-hidden="true">{'\u2009*'}</span> }</span></label>
		<div class="relative">
			<button type="button" tabindex="0" data-slot="form-control" id={`${id}-trigger`} role="combobox" aria-expanded={open ? 'true' : 'false'} data-base-ui-click-trigger="" aria-haspopup="dialog" aria-invalid="false" class={button('outline', 'default', TRIGGER)} onClick={() => {
				open = !open;
				if (open) {
					void search('');
					placePopup(`${key}-trigger`, `${key}-pos`, 'bottom', 'start');
					focusSoon(`#${key}-search`);
				}
			}}>
				<div class="min-w-0 flex flex-1 items-center gap-2 overflow-hidden text-left">
					@if (value === null) {
						<span class="text-muted-foreground">Search</span>
					}
					@if (value !== null) {
						<span class="truncate">{label}</span>
					}
				</div>
				<ChevronsUpDownIcon cls="ml-2 h-4 w-4 shrink-0 opacity-50" />
			</button>
			<input type="hidden" name={name} value={value === null ? '' : String(value)} />
		</div>
		@if (open) {
			<div data-base-ui-portal="">
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (open = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id={`${key}-pos`}>
					<div role="dialog" data-open="" data-side="bottom" data-slot="popover-content" class="z-50 flex w-(--anchor-width) origin-(--transform-origin) flex-col gap-4 rounded-md bg-popover p-0 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (open = false)}>
						<div data-slot="command" class={command.root}>
							<label cmdk-label="" for={`${key}-search`} id={`${key}-search-label`} style="position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;"></label>
							<div data-slot="command-input-wrapper" class="p-1 pb-0">
								<div data-slot="input-group" role="group" class={command.field}>
									<input id={`${key}-search`} data-slot="command-input" autocomplete="off" class={command.input} cmdk-input="" aria-labelledby={`${key}-search-label`} autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" placeholder="Search" value={query} onInput={(event: InputEvent) => void search((event.target as HTMLInputElement).value)} />
									<div role="group" data-slot="input-group-addon" data-align="inline-start" class={command.addon}>
										<SearchIcon cls="size-4 shrink-0 opacity-50" />
									</div>
								</div>
							</div>
							<div data-slot="command-list" role="listbox" tabindex="-1" aria-label="Suggestions" cmdk-list="" class={command.list} attach={drawCompanies(options, createText)} onClick={pick}></div>
						</div>
					</div>
				</div>
			</div>
		}
	</div>
}
