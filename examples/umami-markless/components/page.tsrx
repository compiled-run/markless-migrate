import type { Children } from '@markless/core';
import { Spinner } from './loading.tsrx';

export function PageBody({ width = '1320px', children }: { width?: string; children?: Children }) @{
	<div class="px-3 md:px-6 pb-6 flex flex-col gap-[var(--zen-gap)]" style={{ margin: '0 auto', width: '100%', 'max-width': width, 'min-height': '100vh' }}>{children}</div>
}

export function PageHeader({ title, description = '', border = true, children }: { title: string; description?: string; border?: boolean; children?: Children }) @{
	<div class={border ? 'border-b border-edge py-6 mb-6 grid cols' : 'py-6 mb-6 grid cols'} style="--cols:1fr;--cols-md:1fr 1fr">
		<div class="flex flex-col gap-2">
			<div class="flex flex-row items-center gap-3"><h2 class="font-semibold tracking-tight text-lg md:text-2xl lg:text-3xl">{title}</h2></div>
			<span style="max-width:600px" class="text-sm text-fg-muted truncate" title={description} hidden={!description}>{description}</span>
		</div>
		<div class="flex flex-row justify-end items-center">{children}</div>
	</div>
}

/** Where a page's numbers will stand, while they are on their way: its header and the frame are there at once. */
export function PageWait() @{
	<div class="page-wait bg-surface border border-edge rounded-[var(--zen-radius)] flex justify-center items-center" style="min-height:520px"><Spinner /></div>
}

export function Empty({ text }: { text: string }) @{
	<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;height:100%;min-height:70px;flex-grow:1">{text}</div>
}
