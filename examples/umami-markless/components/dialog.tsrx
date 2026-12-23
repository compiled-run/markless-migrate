import type { Children } from '@markless/core';
import { besidePress, dialogFocus } from '../lib/behaviors.ts';
import { dialog } from '../lib/ui.ts';

const BOX = `${dialog} dialog-box`;

/** What a dialog of another shape holds: gives it the keyboard while it is open. */
export function Held({ open, children }: { open: boolean; children?: Children }) @{
	<div class="contents" attach={dialogFocus(open)}>{children}</div>
}

/** A dialog a page opens by itself: `open` says whether it shows, `onChange` that it was closed. On a phone it is the whole
 * screen; `small` ones stay a box there, as the original's plain dialogs do, and have less room around what they hold. */
export function Dialog({ title, open, onChange, width = '400px', quiet = false, tall = false, small = false, least = '', children }: { title: string; quiet?: boolean; tall?: boolean; small?: boolean; least?: string; open: boolean; onChange: (open: boolean) => void; width?: string; children?: Children }) @{
	// Not the kit's modal: two components deep its onChange runs another component's handler, and left out it can stop a
	// page that is still arriving (umami-LOG.md, 62 and 67)
	<div overlay class="dialog-back" hidden={!open} onDismiss={() => onChange(false)} attach={besidePress} onBeside={() => onChange(false)}>
		<div role="dialog" aria-modal="true" aria-label={title} tabindex={-1} class={BOX} data-small={small ? '' : undefined} style={`--w:${width}${tall ? ';--tall:min(800px, calc(100dvh - 40px))' : ''}${least ? `;--least:${least}` : ''}`}>
			<div class="flex flex-col gap-[var(--zen-gap)]" style="height:100%" attach={dialogFocus(open)}>
				<h2 class={quiet ? 'sr-only' : 'font-semibold tracking-tight text-xl'}>{title}</h2>
				{children}
			</div>
		</div>
	</div>
}
