// acrm/companies/AutocompleteCompanyInput.tsx: a combobox button opening a searchable list of companies, with
// "Create <typed name>" when nothing matches exactly; the chosen company's id goes to a hidden input `name`.
// The options are drawn by a behaviour from each search (Markless cannot add rows in the browser, LOG M11, M13).
import { state } from '@markless/core';
import { ChevronsUpDownIcon } from './icons/chevrons-up-down.tsrx';
import { SearchIcon } from './icons/search.tsrx';
import { focusSoon } from '../lib/popups.ts';
import { placePopup } from '../lib/behaviors.ts';
import { drawCompanies, type Option } from '../lib/company-render.ts';
import { create, getList } from '../lib/data.ts';
import { firstAhead, firstRows } from '../lib/first-rows.ts';
import { button, command, formLabel } from '../lib/ui.ts';

const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';

export function CompanyInput({ id, name, text, initialId, initialName, required, invalid, perPage }: { id: string; name: string; text: string; initialId: number | null; initialName: string; required?: boolean; invalid?: boolean; perPage?: number }) @{
	// State, not the prop: where the browser draws the popup, a prop made of others is not there (LOG M28).
	let key = state(id);
	let open = state(false);
	let size = state(perPage ?? 25);
	let value = state<number | null>(initialId);
	let label = state(initialName);
	let query = state('');
	/** What the list draws; a behaviour follows a state, not an object made of several. */
	let view = state<{ options: Option[]; chosen: number | null; hint?: boolean; asked?: boolean }>({ options: [], chosen: null, asked: true });
	let createText = state('');
	const search = async (q: string) => {
		query = q;
		const found = q ? await getList('companies', { filter: { q }, sort: { field: 'id', order: 'DESC' }, pagination: { page: 1, perPage: size } }) : await firstRows('companies', size);
		const list = found.data.map((c) => ({ id: c.id as number, name: c.name as string }));
		// The company chosen is offered whatever is typed (ra-core's reference input).
		if (value !== null && !list.some((o) => o.id === value)) list.unshift({ id: value, name: label });
		if (q !== query) return;
		view = { options: list, chosen: value, hint: !q };
		createText = q && !list.some((o) => o.name.toLowerCase() === q.toLowerCase()) ? q : '';
	};
	const choose = (o: Option) => {
		// Chosen again, it is taken away, where the field may be empty.
		if (o.id === value && !required) o = { id: null, name: '' } as never;
		value = o.id;
		label = o.name;
		open = false;
	};
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[data-slot="command-item"]');
		if (!item) return;
		if (item.dataset.create !== undefined) void createNew();
		else {
			const o = view.options.find((x) => String(x.id) === item.dataset.id);
			if (o) choose(o);
		}
	};
	const createNew = async () => {
		const company = await create('companies', { name: query });
		choose({ id: company.id, name: company.name });
	};

	<div data-slot="form-item" class="grid gap-2" role="group" data-company-input={id} data-first={`companies:${perPage ?? 25}`} attach={firstAhead} onCompanyset={(event: Event) => {
		const d = (event as CustomEvent<Option | null>).detail;
		value = d ? d.id : null;
		label = d ? d.name : '';
	}}>
		<label data-slot="form-label" class={formLabel()} data-error={invalid ? 'true' : 'false'} for={`${id}-trigger`}><span>{text}@if (required) { <span aria-hidden="true">{'\u2009*'}</span> }</span></label>
		<div class="relative">
			<button type="button" tabindex="0" data-slot="form-control" id={`${id}-trigger`} role="combobox" aria-expanded={open ? 'true' : 'false'} data-base-ui-click-trigger="" aria-haspopup="dialog" aria-invalid={invalid ? 'true' : 'false'} class={button('outline', 'default', TRIGGER)} onClick={() => {
				open = !open;
				if (open) {
					void search('');
					placePopup(`${key}-trigger`, `${key}-pos`, 'bottom', 'center');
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
		@if (invalid) {
			<p class="text-sm text-destructive">Required</p>
		}
		@if (open) {
			<div data-base-ui-portal="">
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (open = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id={`${key}-pos`}>
					<div role="dialog" data-open="" data-side="bottom" data-slot="popover-content" class={command.popup} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (open = false)}>
						<div data-slot="command" class={command.root}>
							<label cmdk-label="" for={`${key}-search`} id={`${key}-search-label`} style="position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;"></label>
							<div data-slot="command-input-wrapper" class="p-1 pb-0">
								<div data-slot="input-group" role="group" class={command.field}>
									<input id={`${key}-search`} data-slot="command-input" autocomplete="off" class={command.input} cmdk-input="" aria-labelledby={`${key}-search-label`} autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" placeholder="Search..." value={query} onInput={(event: InputEvent) => void search((event.target as HTMLInputElement).value)} />
									<div role="group" data-slot="input-group-addon" data-align="inline-start" class={command.addon}>
										<SearchIcon cls="size-4 shrink-0 opacity-50" />
									</div>
								</div>
							</div>
							<div data-slot="command-list" role="listbox" tabindex="-1" aria-label="Suggestions" cmdk-list="" class={command.list} attach={drawCompanies(view, createText)} onClick={pick}></div>
						</div>
					</div>
				</div>
			</div>
		}
	</div>
}
