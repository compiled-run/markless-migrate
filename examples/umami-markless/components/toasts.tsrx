import { state } from '@markless/core';
import { lucide } from '@markless/ui';
import { button } from '../lib/ui.ts';

type Toast = { id: number; text: string; danger: boolean };

/** The messages lib/toasts.ts says, at the bottom right, gone after three seconds. */
export function Toasts() @{
	let list = state<Toast[]>([]);
	const box = 'zen-toast flex items-center gap-3 rounded border shadow-lg bg-surface-overlay px-4 py-3 text-sm min-w-[280px] toast-row';
	<div role="region" aria-live="polite" aria-label="Notifications" data-slot="toaster" class="flex flex-col gap-2 zen-layer-toast fixed bottom-4 right-4 items-end" attach={(element: HTMLElement) => {
		const say = (event: Event) => {
			const { text, variant } = (event as CustomEvent<{ text: string; variant: string }>).detail;
			const id = Date.now() + Math.random();
			list = [...list, { id, text, danger: variant === 'error' }];
			setTimeout(() => (list = list.filter((one) => one.id !== id)), 3000);
		};
		document.addEventListener('umami:toast', say);
		return () => document.removeEventListener('umami:toast', say);
	}}>
		@for (const one of list; key one.id) {
			<div data-slot="toast" class={box}>
				<div class="flex flex-col gap-1" style="flex-grow:1"><span class="text-sm">{one.text}</span></div>
				<button type="button" aria-label="Close" class={button('quiet', 'icon-xs', 'shrink-0 self-start text-fg-muted hover:text-fg')} onClick={() => (list = list.filter((other) => other.id !== one.id))}><lucide.x /></button>
			</div>
		}
	</div>
}
