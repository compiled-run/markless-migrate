// The deals board's Company filter (DealList.tsx: a ReferenceInput with an AutocompleteInput, label hidden, the
// placeholder "Company"): a combobox opening the companies as typed; picking one sends `filterset`
// {key: 'company_id', value} from the field.
import { state } from '@markless/core';
import { ChevronsUpDownIcon } from '../icons/chevrons-up-down.tsrx';
import { SearchIcon } from '../icons/search.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { drawCompanies, type Option } from '../../lib/company-render.ts';
import { getList } from '../../lib/data.ts';
import { firstAhead, firstRows } from '../../lib/first-rows.ts';
import { button, command } from '../../lib/ui.ts';
import { focusSoon } from '../../lib/popups.ts';

const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';

export function FilterCompany({ selectedName, selectedId }: { selectedName: string; selectedId: number | null }) @{
	let open = state(false);
	let query = state('');
	let view = state<{ options: Option[]; chosen: number | null; asked?: boolean }>({ options: [], chosen: null, asked: true });
	const search = async (q: string) => {
		query = q;
		const found = q ? await getList('companies', { filter: { q }, sort: { field: 'id', order: 'DESC' }, pagination: { page: 1, perPage: 25 } }) : await firstRows('companies');
		const list = found.data.map((c) => ({ id: c.id as number, name: c.name as string }));
		// The company chosen is offered whatever is typed (ra-core's reference input).
		if (selectedId !== null && !list.some((o) => o.id === selectedId)) list.unshift({ id: selectedId, name: selectedName });
		if (q === query) view = { options: list, chosen: selectedId };
	};
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[data-id]');
		if (!item) return;
		open = false;
		// From the field, which stays: sent from an option that goes as the list closes, it can be lost.
		document.getElementById('deals-filter-company')!.dispatchEvent(new CustomEvent('filterset', { bubbles: true, detail: { key: 'company_id', value: Number(item.dataset.id) === selectedId ? undefined : Number(item.dataset.id) } }));
	};

	<div data-slot="form-item" class="grid gap-2" role="group" data-first="companies:25" attach={firstAhead}>
		<div class="relative">
			<button type="button" tabindex="0" data-slot="form-control" role="combobox" aria-expanded={open ? 'true' : 'false'} aria-label="Company" data-base-ui-click-trigger="" id="deals-filter-company" aria-haspopup="dialog" aria-invalid="false" class={button('outline', 'default', TRIGGER)} onClick={() => {
				open = !open;
				if (open) {
					void search('');
					placePopup('deals-filter-company', 'deals-filter-company-pos', 'bottom', 'center');
					focusSoon('#deals-company-search');
				}
			}}>
				<div class="min-w-0 flex flex-1 items-center gap-2 overflow-hidden text-left">
					@if (!selectedName) {
						<span class="text-muted-foreground">Company</span>
					}
					@if (selectedName) {
						<span class="truncate">{selectedName}</span>
					}
				</div>
				<ChevronsUpDownIcon cls="ml-2 h-4 w-4 shrink-0 opacity-50" />
			</button>
		</div>
		@if (open) {
			<div data-base-ui-portal="">
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (open = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id="deals-filter-company-pos">
					<div role="dialog" data-open="" data-side="bottom" data-slot="popover-content" class={command.popup} tabindex="-1" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (open = false)}>
						<div data-slot="command" class={command.root}>
							<label cmdk-label="" for="deals-company-search" id="deals-company-search-label" style="position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;"></label>
							<div data-slot="command-input-wrapper" class="p-1 pb-0">
								<div data-slot="input-group" role="group" class={command.field}>
									<input data-slot="command-input" autocomplete="off" class={command.input} cmdk-input="" id="deals-company-search" aria-labelledby="deals-company-search-label" autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" placeholder="Search..." value={query} onInput={(event: InputEvent) => void search((event.target as HTMLInputElement).value)} />
									<div role="group" data-slot="input-group-addon" data-align="inline-start" class={command.addon}>
										<SearchIcon cls="size-4 shrink-0 opacity-50" />
									</div>
								</div>
							</div>
							<div data-slot="command-list" role="listbox" tabindex="-1" aria-label="Suggestions" cmdk-list="" class={command.list} attach={drawCompanies(view, '')} onClick={pick}></div>
						</div>
					</div>
				</div>
			</div>
		}
	</div>
}
