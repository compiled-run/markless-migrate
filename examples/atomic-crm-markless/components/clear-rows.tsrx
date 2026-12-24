// admin/simple-form-iterator.tsx's ClearArrayButton with admin/confirm.tsx: beside "Add" while a list has rows, it asks,
// then tells the list's group (`list`, its id) with `rowsclear`. It goes with the last row, and its dialog with it, at once.
import { state } from '@markless/core';
import { CircleAlertIcon } from './icons/circle-alert.tsrx';
import { CircleCheckBigIcon } from './icons/circle-check-big.tsrx';
import { TrashIcon } from './icons/trash.tsrx';
import { XIcon } from './icons/x.tsrx';
import { button, dialog } from '../lib/ui.ts';

export function ClearRows({ list }: { list: string }) @{
	let asking = state(false);

	<span style="display: contents;">
		<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip="Clear the list" data-tip-plain="" class={button('ghost', 'icon')} onClick={() => (asking = true)}>
			<TrashIcon cls="h-5 w-5 text-red-500" />
		</button>
		@if (asking) {
			<div data-base-ui-portal="" data-slot="dialog-portal">
				<div role="presentation" data-base-ui-inert="" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
				<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={() => (asking = false)}></div>
				<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content()} aria-labelledby="clear-rows-title" aria-describedby="clear-rows-description" style="--nested-dialogs: 0;" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (asking = false)}>
					<div data-slot="dialog-header" class={dialog.header}>
						<h2 id="clear-rows-title" data-slot="dialog-title" class={dialog.title}>Clear the list</h2>
						<p id="clear-rows-description" data-slot="dialog-description" class={dialog.description}>Are you sure you want to clear the whole list?</p>
					</div>
					<div data-slot="dialog-footer" class={dialog.footer}>
						<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'default', 'gap-1')} onClick={() => (asking = false)}>
							<CircleAlertIcon cls="h-5 w-5" />
							Cancel
						</button>
						<button type="button" tabindex="0" data-slot="button" class={button('default', 'default', 'gap-1')} onClick={() => document.getElementById(list)?.dispatchEvent(new CustomEvent('rowsclear'))}>
							<CircleCheckBigIcon cls="h-5 w-5" />
							Confirm
						</button>
					</div>
					<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={() => (asking = false)}>
						<XIcon />
						<span class="sr-only">Close</span>
					</button>
				</div>
			</div>
		}
	</span>
}
