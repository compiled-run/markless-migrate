import type { Children } from '@markless/core';

/** A thing that can be done to something, said on the left, its button on the right. */
export function ActionRow({ label, text, children }: { label: string; text: string; children?: Children }) @{
	<div class="flex flex-row justify-between items-center gap-[var(--zen-gap)]">
		<div class="flex flex-col gap-2"><span class="font-bold">{label}</span><span class="text-fg-muted">{text}</span></div>
		<div class="flex flex-row items-center gap-[var(--zen-gap)]">{children}</div>
	</div>
}
