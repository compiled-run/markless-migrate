// The deals board's Company filter (DealList.tsx: a ReferenceInput with an AutocompleteInput, label hidden, the
// placeholder "Company"): a combobox opening the companies as typed; picking one sends `filterset`
// {key: 'company_id', value} from the field.
import { state } from '@markless/core';
import { ChevronsUpDownIcon, SearchIcon } from '../icons.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { drawCompanies, type Option } from '../../lib/company-render.ts';
import { getList } from '../../lib/data.ts';
import { button, command } from '../../lib/ui.ts';

const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';

export function FilterCompany({ selectedName }: { selectedName: string }) @{
	let open = state(false);
	let query = state('');
	let options = state<Option[]>([]);
	const search = async (q: string) => {
		query = q;
		const found = await getList('companies', { filter: q ? { q } : {}, sort: { field: 'name', order: 'ASC' }, pagination: { page: 1, perPage: 25 } });
		if (q === query) options = found.data.map((c) => ({ id: c.id as number, name: c.name as string }));
	};
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[data-id]');
		if (!item) return;
		open = false;
		item.dispatchEvent(new CustomEvent('filterset', { bubbles: true, detail: { key: 'company_id', value: Number(item.dataset.id) } }));
	};

	<div data-slot="form-item" class="grid gap-2" role="group">
		<div class="relative">
			<button type="button" tabindex="0" data-slot="form-control" role="combobox" aria-expanded={open ? 'true' : 'false'} aria-label="Company" data-base-ui-click-trigger="" id="deals-filter-company" aria-haspopup="dialog" aria-invalid="false" class={button('outline', 'default', TRIGGER)} onClick={() => {
				open = !open;
				if (open) {
					void search('');
					placePopup('deals-filter-company', 'deals-filter-company-pos', 'bottom', 'start');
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
					<div role="dialog" data-open="" data-side="bottom" data-slot="popover-content" class="z-50 flex w-(--anchor-width) origin-(--transform-origin) flex-col gap-4 rounded-md bg-popover p-0 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
						<div data-slot="command" class={command.root}>
							<label cmdk-label="" for="deals-company-search" id="deals-company-search-label" style="position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;"></label>
							<div data-slot="command-input-wrapper" class="p-1 pb-0">
								<div data-slot="input-group" role="group" class={command.field}>
									<input data-slot="command-input" autocomplete="off" class={command.input} cmdk-input="" id="deals-company-search" aria-labelledby="deals-company-search-label" autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" placeholder="Search" value={query} onInput={(event: InputEvent) => void search((event.target as HTMLInputElement).value)} />
									<div role="group" data-slot="input-group-addon" data-align="inline-start" class={command.addon}>
										<SearchIcon cls="size-4 shrink-0 opacity-50" />
									</div>
								</div>
							</div>
							<div data-slot="command-list" role="listbox" tabindex="-1" aria-label="Suggestions" cmdk-list="" class={command.list} attach={drawCompanies(options, '')} onClick={pick}></div>
						</div>
					</div>
				</div>
			</div>
		}
	</div>
}
