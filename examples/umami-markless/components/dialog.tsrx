import type { Children } from '@markless/core';
import { modal } from '@markless/ui';
import { dialogFocus } from '../lib/behaviors.ts';
import { dialog } from '../lib/ui.ts';

const BOX = `${dialog} dialog-box`;

/** What a dialog of another shape holds: gives it the keyboard while it is open. */
export function Held({ open, children }: { open: boolean; children?: Children }) @{
	<div class="contents" attach={dialogFocus(open)}>{children}</div>
}

/** A dialog a page opens by itself: `open` says whether it shows, `onChange` that it was closed. */
export function Dialog({ title, open, onChange, width = '400px', quiet = false, tall = false, children }: { title: string; quiet?: boolean; tall?: boolean; open: boolean; onChange: (open: boolean) => void; width?: string; children?: Children }) @{
	// Not the kit's own onChange: two components deep it runs the first handler of the wrong component (umami-LOG.md, 62)
	<modal.root open={open}>
		<modal.backdrop class="dialog-back">
			<modal.content class={BOX} style={`--w:${width}${tall ? ';--tall:min(800px, calc(100dvh - 40px))' : ''}`}>
				<div class="flex flex-col gap-[var(--zen-gap)]" style="height:100%" attach={dialogFocus(open)} onDismissed={() => onChange(false)}>
					<modal.title class={quiet ? 'sr-only' : 'font-semibold tracking-tight text-xl'}>{title}</modal.title>
					{children}
				</div>
			</modal.content>
		</modal.backdrop>
	</modal.root>
}
