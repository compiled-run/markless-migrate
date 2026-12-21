// The settings' currency (an AutocompleteInput over Intl's currencies, shown by code): a combobox button opening the
// list (drawn by a behaviour, LOG M11), the code in a hidden input `currency`.
import { state } from '@markless/core';
import { ChevronsUpDownIcon } from '../icons.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { drawChoices } from '../../lib/contacts-input-render.ts';
import { button } from '../../lib/ui.ts';

const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';

function currencies(): { id: string; name: string }[] {
	const names = new Intl.DisplayNames(navigator.languages as string[], { type: 'currency' });
	return Intl.supportedValuesOf('currency').map((code) => ({ id: code, name: `${code} – ${names.of(code)}` }));
}

export function CurrencyPicker({ initial }: { initial: string }) @{
	let currency = state(initial);
	let picker = state<{ open: boolean; options: { id: string; name: string }[] }>({ open: false, options: [] });
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[cmdk-item]');
		if (!item?.dataset.id) return;
		currency = item.dataset.id;
		picker = { open: false, options: [] };
	};

	<div data-slot="form-item" class="grid gap-2" role="group">
		<div class="relative">
			<button type="button" tabindex="0" data-slot="form-control" role="combobox" aria-expanded={picker.open ? 'true' : 'false'} id="settings-currency" aria-haspopup="dialog" aria-invalid="false" class={button('outline', 'default', TRIGGER)} onClick={() => {
				if (picker.open) picker = { open: false, options: [] };
				else {
					picker = { open: true, options: currencies() };
					placePopup('settings-currency', 'settings-currency-pos', 'bottom', 'start');
				}
			}}>
				<div class="min-w-0 flex flex-1 items-center gap-2 overflow-hidden text-left">{currency}</div>
				<ChevronsUpDownIcon cls="ml-2 h-4 w-4 shrink-0 opacity-50" />
			</button>
			<input type="hidden" name="currency" value={currency} />
			<div role="presentation" class="isolate z-50 outline-none" id="settings-currency-pos">
				<div data-slot="command-list" role="listbox" class="no-scrollbar max-h-72 overflow-y-auto" attach={drawChoices(picker, 0)} onClick={pick}></div>
			</div>
		</div>
	</div>
}
