import { computed } from '@markless/core';
import { lucide, select } from '@markless/ui';
import { choiceOption, popup, selectTrigger } from '../lib/ui.ts';

export type Choice = { readonly value: string; readonly label: string; readonly divider?: boolean };
const LABEL = 'flex items-center gap-2 text-sm leading-none font-semibold select-none mb-2';

/** The kit's Select: one of a few. `text` is what the button says when it is not simply the chosen option. */
export function Choose({ value, options, onChange, text = '', label = '', name = '', width = '', end = false, disabled = false, icon = '' }: {
	value: string;
	options: readonly Choice[];
	onChange: (value: string) => void;
	text?: string;
	label?: string;
	name?: string;
	width?: string;
	end?: boolean;
	disabled?: boolean;
	icon?: string;
}) @{
	const shown = computed(() => text || (options.find((one) => one.value === value)?.label ?? ''));
	// onOpenChange does nothing here. Left out, a select in a part of the page that arrives late keeps that part from
	// ever arriving (LOG 53).
	<select.root value={value} onChange={onChange} onOpenChange={() => {}} disabled={disabled} class="choose" data-end={end ? '' : undefined}>
		<select.label class={LABEL} hidden={!label}>{label}</select.label>
		<select.trigger role="combobox" class={selectTrigger} style={width ? `width:${width}` : undefined} aria-label={label || name}>
			<span class="flex flex-row items-center gap-3 truncate text-start">
				<span class="inline-flex items-center justify-center shrink-0" hidden={icon !== 'calendar'}><lucide.calendar class="w-4 h-4" /></span>
				<span class="truncate">{shown}</span>
			</span>
			<lucide.chevrondown class="w-4 h-4 text-fg-muted" />
		</select.trigger>
		<select.content class={popup}>
			<div class="grid gap-1 p-1">
				@for (const one of options; key one.value) {
					<div class={one.divider ? 'border-t border-edge-muted pt-1' : ''} role="presentation">
						<select.item value={one.value} class={choiceOption}>
							<select.itemlabel>{one.label}</select.itemlabel>
							<select.itemindicator class="mark"><lucide.check class="w-4 h-4" /></select.itemindicator>
						</select.item>
					</div>
				}
			</div>
		</select.content>
	</select.root>
}
