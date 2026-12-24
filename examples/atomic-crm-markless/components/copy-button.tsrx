// CopyPaste (acrm/settings/ProfilePage.tsx) and the phone's CopyPasteRow (SettingsPageMobile.tsx): pressed, each copies its
// text and says so for a moment, by its words ("Copied!") and by a check in place of its sign.
import { state } from '@markless/core';
import { CheckIcon } from './icons/check.tsrx';
import { CopyIcon } from './icons/copy.tsrx';
import { button } from '../lib/ui.ts';

const ROW = 'group/item flex w-full items-center rounded-md border text-sm transition-colors duration-100 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [a]:transition-colors [a]:hover:bg-muted border-transparent gap-2.5 px-3 py-2.5 cursor-pointer flex-nowrap';

export function CopyButton({ text }: { text: string }) @{
	let copied = state(false);
	const copy = () => {
		copied = true;
		void navigator.clipboard?.writeText(text);
		setTimeout(() => (copied = false), 1500);
	};

	<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip={copied ? 'Copied!' : 'Copy'} class={button('ghost', 'default', 'normal-case justify-between w-full')} onClick={copy}>
		<span class="overflow-hidden text-ellipsis">{text}</span>
		@if (copied) {
			<CheckIcon cls="h-4 w-4 ml-2" />
		} @else {
			<CopyIcon cls="h-4 w-4 ml-2" />
		}
	</button>
}

export function CopyRow({ text }: { text: string }) @{
	let copied = state(false);
	const copy = () => {
		copied = true;
		void navigator.clipboard?.writeText(text);
		setTimeout(() => (copied = false), 1500);
	};

	<div data-slot="tooltip-trigger" data-tip={copied ? 'Copied!' : 'Copy'} data-variant="default" data-size="sm" class={ROW} onClick={copy}>
		<div data-slot="item-content" class="flex flex-1 flex-col gap-1 group-data-[size=xs]/item:gap-0 [&+[data-slot=item-content]]:flex-none overflow-hidden">
			<div data-slot="item-title" class="line-clamp-1 flex w-fit items-center gap-2 text-sm leading-snug underline-offset-4 font-normal truncate">{text}</div>
		</div>
		<div data-slot="item-actions" class="flex items-center gap-2 shrink-0">
			@if (copied) {
				<CheckIcon cls="size-4 text-muted-foreground" />
			} @else {
				<CopyIcon cls="size-4 text-muted-foreground" />
			}
		</div>
	</div>
}
