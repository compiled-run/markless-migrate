import type { Children } from '@markless/core';
import { modal } from '@markless/ui';
import { dialog } from '../lib/ui.ts';

const BOX = `${dialog} dialog-box`;

/** A dialog a page opens by itself: `open` says whether it shows, `onChange` that it was closed. */
export function Dialog({ title, open, onChange, width = '400px', children }: { title: string; open: boolean; onChange: (open: boolean) => void; width?: string; children?: Children }) @{
	<modal.root open={open} onChange={onChange}>
		<modal.backdrop class="dialog-back">
			<modal.content class={BOX} style={{ '--w': width }}>
				<modal.title class="font-semibold tracking-tight text-lg mb-6">{title}</modal.title>
				{children}
			</modal.content>
		</modal.backdrop>
	</modal.root>
}
