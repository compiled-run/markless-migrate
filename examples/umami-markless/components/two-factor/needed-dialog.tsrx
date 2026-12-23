import type { Children } from '@markless/core';
import { dialog } from '../../lib/ui.ts';

const BOX = `${dialog} dialog-box`;

/** A dialog that cannot be left. Not the library's modal: that one closes itself on Escape before it says so (umami-LOG.md, finding 32). The page under it is inert. */
export function NeededDialog({ title, width, hidden = false, children }: { title: string; width: string; hidden?: boolean; children?: Children }) @{
	<div class="dialog-back" hidden={hidden}>
		<div role="dialog" aria-modal="true" aria-label={title} class={BOX} style={`--w:${width}`}>
			<div class="flex flex-col gap-[var(--zen-gap)]" style="height:100%"><h2 class="font-semibold tracking-tight text-xl">{title}</h2>{children}</div>
		</div>
	</div>
}
