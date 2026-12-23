import { computed } from '@markless/core';

const ITEM = 'toggle-item inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium cursor-pointer outline-none transition-[color,background-color,box-shadow,border-color] hover:bg-interactive-hover bg-transparent border border-transparent h-9 min-w-9 px-2 shrink-0 rounded-none focus-visible:z-10 focus-visible:border-focus-ring focus-visible:ring-[3px] focus-visible:ring-focus-ring/50 [&:not(:first-child)]:border-l [&:not(:first-child)]:border-l-edge';

/** The kit's ToggleGroup: a few buttons, one of them down. */
export function ToggleGroup({ items, value, onChange, label }: { items: readonly { readonly id: string; readonly label: string }[]; value: string; onChange: (value: string) => void; label?: string }) @{
	// Named: a prop read in a handler that also calls a callback is undefined when the parent only hands it on (umami-LOG.md, 72)
	const now = computed(() => value);
	<div role="group" aria-label={label} class="toggle-group inline-flex w-fit items-center flex-row gap-0 bg-surface shadow-sm border border-edge rounded overflow-hidden" data-value={value} onClick={(event: MouseEvent) => {
		const id = (event.target as HTMLElement).closest('button')?.dataset.id;
		if (id && id !== now) onChange(id);
	}}>
		@for (const item of items.map((one) => ({ ...one, on: one.id === value })); key item.id) {
			<button type="button" class={ITEM} data-id={item.id} aria-pressed={item.on ? 'true' : 'false'}>{item.label}</button>
		}
	</div>
}
