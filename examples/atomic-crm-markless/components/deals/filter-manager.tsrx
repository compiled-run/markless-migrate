// The deals board's account manager filter for an administrator (admin/AccountManagerInput.tsx in DealList.tsx): a
// combobox of the active users with "Clear value"; picking one sends `filterset` {key: 'sales_id', value} from the field, picking the
// chosen one again takes it away.
import { state } from '@markless/core';
import { ChevronsUpDownIcon } from '../icons/chevrons-up-down.tsrx';
import { SearchIcon } from '../icons/search.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { focusSoon } from '../../lib/popups.ts';
import { button, command } from '../../lib/ui.ts';

const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';

export function FilterManager({ sales, chosen, label }: { sales: { value: string; label: string }[]; chosen: string; label: string }) @{
	let open = state(false);
	let query = state('');
	// From the field, which stays: sent from an option that goes as the list closes, it can be lost.
	const send = (value: number | undefined) => document.getElementById('deals-manager')!.dispatchEvent(new CustomEvent('filterset', { bubbles: true, detail: { key: 'sales_id', value } }));
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[data-value]');
		if (!item) return;
		open = false;
		send(item.hasAttribute('data-chosen') ? undefined : Number(item.dataset.value));
	};

	<div data-slot="form-item" class="grid gap-2" role="group">
		<div class="relative">
			<button type="button" tabindex="0" data-slot="form-control" id="deals-manager" role="combobox" aria-expanded={open ? 'true' : 'false'} aria-label="Account manager" data-base-ui-click-trigger="" aria-haspopup="dialog" aria-invalid="false" class={button('outline', 'default', chosen ? `${TRIGGER} pr-9` : TRIGGER)} onClick={() => {
				open = !open;
				if (open) {
					placePopup('deals-manager', 'deals-manager-pos', 'bottom', 'start');
					focusSoon('#deals-manager-search');
				}
			}}>
				<div class="min-w-0 flex flex-1 items-center gap-2 overflow-hidden text-left">
					@if (!chosen) {
						<span class="text-muted-foreground">Account manager</span>
					}
					@if (chosen) {
						<span class="truncate">{label}</span>
					}
				</div>
				<ChevronsUpDownIcon cls="ml-2 h-4 w-4 shrink-0 opacity-50" />
			</button>
			@if (chosen) {
				<button type="button" aria-label="Clear value" class="absolute top-1/2 -translate-y-1/2 rounded-sm text-muted-foreground opacity-50 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 right-8" onClick={() => send(undefined)}>
					<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x h-4 w-4" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
				</button>
			}
		</div>
		@if (open) {
			<div data-base-ui-portal="">
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (open = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id="deals-manager-pos">
					<div role="dialog" data-open="" data-side="bottom" data-slot="popover-content" class={command.popup} tabindex="-1" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (open = false)}>
						<div data-slot="command" class={command.root}>
							<label cmdk-label="" for="deals-manager-search" id="deals-manager-search-label" style="position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;"></label>
							<div data-slot="command-input-wrapper" class="p-1 pb-0">
								<div data-slot="input-group" role="group" class={command.field}>
									<input data-slot="command-input" autocomplete="off" class={command.input} cmdk-input="" id="deals-manager-search" aria-labelledby="deals-manager-search-label" autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" placeholder="Search..." value={query} onInput={(event: InputEvent) => (query = (event.target as HTMLInputElement).value)} />
									<div role="group" data-slot="input-group-addon" data-align="inline-start" class={command.addon}>
										<SearchIcon cls="size-4 shrink-0 opacity-50" />
									</div>
								</div>
							</div>
							<div data-slot="command-list" role="listbox" tabindex="-1" aria-label="Suggestions" cmdk-list="" class={command.list} onClick={pick}>
								<div data-slot="command-empty" class="py-6 text-center text-sm" role="presentation" hidden={sales.some((s) => s.label.toLowerCase().includes(query.toLowerCase()))}>No matching item found.</div>
								<div data-slot="command-group" class={command.group} cmdk-group="" role="presentation">
									<div cmdk-group-items="" role="group">
										@for (const s of sales; key s.value) {
											<div role="option" data-slot="command-item" cmdk-item="" aria-selected="false" data-selected="false" class={command.item} data-value={s.value} data-chosen={s.value === chosen ? '' : undefined} hidden={!s.label.toLowerCase().includes(query.toLowerCase())}><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={s.value === chosen ? 'lucide lucide-check mr-2 h-4 w-4 opacity-100' : 'lucide lucide-check mr-2 h-4 w-4 opacity-0'} aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>{s.label}</div>
										}
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		}
	</div>
}
