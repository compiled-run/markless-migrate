// The settings' currency (admin/autocomplete-input.tsx over Intl's currencies, the button showing the code): a combobox
// button opening a searchable list, ranked as cmdk ranks it (lib/command-score.ts) and drawn by a behaviour (LOG M11),
// the code in a hidden input `currency`.
import { state } from '@markless/core';
import { ChevronsUpDownIcon } from '../icons/chevrons-up-down.tsrx';
import { SearchIcon } from '../icons/search.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { ranked } from '../../lib/command-score.ts';
import { drawCurrencies, type Currency } from '../../lib/contacts-input-render.ts';
import { focusSoon } from '../../lib/popups.ts';
import { button, command } from '../../lib/ui.ts';

const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';

function currencies(): Currency[] {
	const names = new Intl.DisplayNames(navigator.languages as string[], { type: 'currency' });
	return Intl.supportedValuesOf('currency').map((code) => ({ id: code, name: `${code} – ${names.of(code)}` }));
}

export function CurrencyPicker({ initial }: { initial: string }) @{
	let currency = state(initial);
	let open = state(false);
	let options = state<Currency[]>([]);
	const search = (text: string) => {
		options = ranked(currencies(), text, (c) => ({ value: c.id, keywords: [c.name] }));
	};
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[cmdk-item]');
		if (!item?.dataset.id) return;
		currency = item.dataset.id;
		open = false;
	};

	<div data-slot="form-item" class="grid gap-2" role="group">
		<div class="relative">
			<button type="button" tabindex="0" data-slot="form-control" role="combobox" aria-expanded={open ? 'true' : 'false'} id="settings-currency" aria-haspopup="dialog" aria-invalid="false" class={button('outline', 'default', TRIGGER)} onClick={() => {
				open = !open;
				if (open) {
					search('');
					placePopup('settings-currency', 'settings-currency-pos', 'bottom', 'center');
					focusSoon('#settings-currency-search');
				}
			}}>
				<div class="min-w-0 flex flex-1 items-center gap-2 overflow-hidden text-left">{currency}</div>
				<ChevronsUpDownIcon cls="ml-2 h-4 w-4 shrink-0 opacity-50" />
			</button>
			<input type="hidden" name="currency" value={currency} />
		</div>
		@if (open) {
			<div data-base-ui-portal="" data-modal="true">
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (open = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id="settings-currency-pos">
					<div role="dialog" data-open="" data-side="bottom" data-align="center" tabindex="-1" data-slot="popover-content" class={command.popup} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (open = false)}>
						<div tabindex="-1" data-slot="command" class={command.root} cmdk-root="">
							<label cmdk-label="" for="settings-currency-search" id="settings-currency-search-label" style="position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;"></label>
							<div data-slot="command-input-wrapper" class="p-1 pb-0">
								<div data-slot="input-group" role="group" class={command.field}>
									<input id="settings-currency-search" data-slot="command-input" class={command.input} placeholder="Search..." cmdk-input="" autocomplete="off" autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" aria-labelledby="settings-currency-search-label" type="text" onInput={(event: InputEvent) => search((event.target as HTMLInputElement).value)} />
									<div role="group" data-slot="input-group-addon" data-align="inline-start" class={command.addon}>
										<SearchIcon cls="size-4 shrink-0 opacity-50" />
									</div>
								</div>
							</div>
							<div data-slot="command-list" role="listbox" tabindex="-1" aria-label="Suggestions" cmdk-list="" class={command.list} attach={drawCurrencies(options, currency)} onClick={pick}></div>
						</div>
					</div>
				</div>
			</div>
		}
	</div>
}
