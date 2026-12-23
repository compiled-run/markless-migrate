// A list row's selection checkbox (Base UI Checkbox). It keeps its own checked state (a row cannot read the page's
// selection: LOG M12) and tells the list with a `rowselect` event; the list sets it with `rowset`.
import { state } from '@markless/core';
import { checkbox, checkboxIndicator } from '../lib/ui.ts';

const HIDDEN_INPUT = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';

export function RowCheckbox({ id }: { id: number }) @{
	let checked = state(false);

	<div class="px-4 py-3 flex items-center cursor-pointer" data-row-checkbox="" data-row-id={String(id)} onRowset={(event: Event) => (checked = Boolean((event as CustomEvent<boolean>).detail))} onClick={(event: MouseEvent) => {
		checked = !checked;
		(event.currentTarget as HTMLElement | null)?.dispatchEvent(new CustomEvent('rowselect', { bubbles: true, detail: { id: Number((event.target as HTMLElement).closest('[data-row-id]')?.getAttribute('data-row-id')), checked, range: event.shiftKey } }));
	}}>
		<span data-checked={checked ? '' : undefined} data-unchecked={checked ? undefined : ''} role="checkbox" tabindex="0" aria-checked={checked ? 'true' : 'false'} data-slot="checkbox" class={checkbox('cursor-pointer')}>
			@if (checked) {
				<span data-checked="" data-slot="checkbox-indicator" class={checkboxIndicator}>
					<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
				</span>
			}
		</span>
		<input tabindex="-1" aria-hidden="true" type="checkbox" checked={checked} style={HIDDEN_INPUT} />
	</div>
}
