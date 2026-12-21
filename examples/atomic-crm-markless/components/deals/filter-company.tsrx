// The deals board's Company filter (DealList.tsx: a ReferenceInput with an AutocompleteInput, label hidden, the
// placeholder "Company"): a combobox opening the companies as typed; picking one sends `filterset`
// {key: 'company_id', value} from the field.
import { state } from '@markless/core';
import { ChevronsUpDownIcon } from '../icons.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { drawCompanies, type Option } from '../../lib/company-render.ts';
import { getList } from '../../lib/data.ts';
import { button, command, input } from '../../lib/ui.ts';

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
					<span class="text-muted-foreground" hidden={Boolean(selectedName)}>Company</span>
					<span class="truncate" hidden={!selectedName}>{selectedName}</span>
				</div>
				<ChevronsUpDownIcon cls="ml-2 h-4 w-4 shrink-0 opacity-50" />
			</button>
		</div>
		<div data-base-ui-portal="" hidden={!open}>
			<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (open = false)}></div>
			<div role="presentation" class="isolate z-50 outline-none" id="deals-filter-company-pos">
				<div role="dialog" data-slot="popover-content" class="z-50 flex w-(--anchor-width) origin-(--transform-origin) flex-col gap-4 rounded-md bg-popover p-0 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden">
					<div data-slot="command" class={command.root}>
						<div data-slot="command-input-wrapper" class="p-1 pb-0">
							<input data-slot="command-input" class={input('h-8')} placeholder={open ? 'Search' : undefined} value={query} onInput={(event: InputEvent) => void search((event.target as HTMLInputElement).value)} />
						</div>
						<div data-slot="command-list" role="listbox" class={command.list} attach={drawCompanies(options, '')} onClick={pick}></div>
					</div>
				</div>
			</div>
		</div>
	</div>
}
