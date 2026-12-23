import type { Children } from '@markless/core';
import { modal } from '@markless/ui';
import { focusWhen } from '../lib/behaviors.ts';
import { dialog } from '../lib/ui.ts';

const BOX = `${dialog} dialog-box`;

/** A dialog a page opens by itself: `open` says whether it shows, `onChange` that it was closed. */
export function Dialog({ title, open, onChange, width = '400px', quiet = false, tall = false, children }: { title: string; quiet?: boolean; tall?: boolean; open: boolean; onChange: (open: boolean) => void; width?: string; children?: Children }) @{
	<modal.root open={open} onChange={onChange}>
		<modal.backdrop class="dialog-back">
			<modal.content class={BOX} style={`--w:${width}${tall ? ';--tall:min(800px, calc(100dvh - 40px))' : ''}`}>
				<div class="flex flex-col gap-[var(--zen-gap)]" style="height:100%" attach={focusWhen(open)}>
					<modal.title class={quiet ? 'sr-only' : 'font-semibold tracking-tight text-xl'}>{title}</modal.title>
					{children}
				</div>
			</modal.content>
		</modal.backdrop>
	</modal.root>
}
