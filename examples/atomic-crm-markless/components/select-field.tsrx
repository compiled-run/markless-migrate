// admin/select-input.tsx over Base UI's Select: a labelled trigger (role combobox), the chosen option's label, a
// hidden input holding the value (read by the form on submit), "Clear value", and a listbox of the choices.
import { state } from '@markless/core';
import { closestHome } from '../lib/popups.ts';
import { ChevronDownIcon } from './icons/chevron-down.tsrx';
import { XIcon } from './icons/x.tsrx';
import { placePopup, touched } from '../lib/behaviors.ts';
import { cn, formLabel, select } from '../lib/ui.ts';
import { hexToRgb } from '../lib/contacts.ts';
import type { Labeled } from '../lib/config.ts';

const PLAIN = "flex items-center justify-between gap-1.5 rounded-md border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-9 data-[size=sm]:h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 transition-[color,box-shadow]";
const TRIGGER = cn(PLAIN, 'w-full transition-all hover:bg-accent');
/** Its scrollbar is hidden, as Base UI's list has it. */
const LIST = 'p-1 base-ui-disable-scrollbar';
// An empty select shows an em space, as the kit's SelectInput (its placeholder)
const label = (options: readonly Labeled[], value: string) => options.find((o) => o.value === value)?.label ?? '\u2003';
const dot = (options: readonly Labeled[], value: string) => {
	const color = (options.find((o) => o.value === value) as { color?: string } | undefined)?.color;
	return color ? `background-color: ${hexToRgb(color)};` : '';
};

export function SelectField({ id, name, text, required, options, initial, cls, clearable, swatch, bare, plain, trigger, size }: { id: string; name: string; text: string; required: boolean; options: Labeled[]; initial: string; cls?: string; clearable?: boolean; swatch?: boolean; bare?: boolean; plain?: boolean; trigger?: string; size?: string }) @{
	// State, not the prop: where the browser draws the popup, a prop made of others is not there (LOG M28).
	let key = state(id);
	let value = state(initial);
	let open = state(false);
	const colored = Boolean(swatch) || options.some((o) => (o as { color?: string }).color);
	// The value is read off the option: where the browser draws the field (a dialog, a note being edited), a row's own
	// handler does not get its item (LOG M28).
	// Heard here, not on the button: in a form the browser draws, a handler inside its `@if` is not found (LOG M36).
	const clear = (event: MouseEvent) => {
		if ((event.target as Element).closest('[data-clear]')) value = '';
	};
	/** A list that lies over its trigger closes as the focus comes back there (Base UI's `alignItemWithTrigger`). */
	const focused = () => {
		if (document.getElementById(`${key}-pos`)?.getAttribute('data-side') === 'none') open = false;
	};
	const pick = (event: MouseEvent) => {
		const option = (event.target as Element).closest<HTMLElement>('[role="option"]');
		if (!option) return;
		const v = option.dataset.value ?? '';
		const trigger = closestHome(option, '[data-select-field]')!.querySelector<HTMLElement>('[data-slot="select-trigger"]')!;
		value = v;
		open = false;
		trigger.dispatchEvent(new CustomEvent('selectchange', { bubbles: true, detail: v }));
		trigger.focus();
	};

	<div data-slot="form-item" class={bare ? 'contents' : (cls ?? 'grid gap-2 w-full min-w-20')} role={bare ? undefined : 'group'} data-select-field={id} onSelectset={(event: Event) => (value = String((event as CustomEvent<string>).detail ?? ''))}>
		@if (text) {
			<label data-slot="form-label" class={formLabel()} data-error="false" id={`${id}-label`} for={`${id}-trigger`}>
				<span>{text}@if (required) { <span aria-hidden="true">{'\u2009*'}</span> }</span>
			</label>
		}
		<div class={bare ? 'contents' : 'relative'} onClick={clear}>
			<button type="button" tabindex="0" id={`${id}-trigger`} role="combobox" aria-expanded={open ? 'true' : 'false'} aria-haspopup="listbox" aria-labelledby={`${id}-label`} data-slot="select-trigger" data-size={size ?? 'default'} data-placeholder={value ? undefined : ''} class={plain ? cn(PLAIN, trigger) : trigger ? cn(TRIGGER, trigger) : TRIGGER} onFocus={focused} onClick={(event: MouseEvent) => {
				open = !open;
				if (open) placePopup(`${key}-trigger`, `${key}-pos`, touched(event) ? 'bottom' : 'over', 'center');
			}}>
				<span data-slot="select-value" data-placeholder={value ? undefined : ''} class={value && clearable !== false && !bare ? 'flex flex-1 text-left pr-6' : 'flex flex-1 text-left'}>
					@if (colored) {
						<div class={swatch ? 'flex items-center gap-2' : undefined}>
							@if (!swatch && dot(options, value)) {
								<div class="group relative inline-block mr-2">
									<span class="inline-block w-2.5 h-2.5 rounded-full" style={dot(options, value)}></span>
									<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{dot(options, value) && !swatch ? label(options, value) : ''}</div>
								</div>
							}
							@if (swatch && dot(options, value)) {
								<span class="inline-block w-2.5 h-2.5 rounded-full" style={dot(options, value)}></span>
							}
							{dot(options, value) && !swatch ? ' ' : ''}
							{label(options, value)}
						</div>
					}
					{colored ? '' : label(options, value)}
				</span>
				<span aria-hidden="true" class="pointer-events-none flex text-muted-foreground"><ChevronDownIcon cls="size-4" /></span>
			</button>
			<input tabindex="-1" aria-hidden="true" name={name} value={value} style="clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;" />
			@if (value && clearable !== false && !bare) {
				<button type="button" aria-label="Clear value" class="absolute top-1/2 -translate-y-1/2 rounded-sm text-muted-foreground opacity-50 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 right-7" data-clear="">
					<XIcon cls="h-4 w-4" />
				</button>
			}
		</div>
		@if (open) {
			<div data-base-ui-portal="">
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (open = false)}></div>
				<div data-open="" data-side="bottom" data-align="center" role="presentation" class="isolate z-50" id={`${key}-pos`}>
					<div data-open="" data-side="bottom" data-align="center" tabindex="-1" role="presentation" data-slot="select-content" data-align-trigger="true" class={select.content()} onClick={pick} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (open = false)}>
						<div role="listbox" class={LIST}>
							@for (const o of options; key o.value) {
								<div role="option" tabindex={o.value === value ? '0' : '-1'} aria-selected={o.value === value ? 'true' : 'false'} data-selected={o.value === value ? '' : undefined} data-slot="select-item" class={select.item()} data-value={o.value}>
									<div class={select.itemText}>{o.label}</div>
									<span class={select.itemIndicator} data-selected="" aria-hidden="true" hidden={o.value !== value}><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check pointer-events-none" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg></span>
								</div>
							}
						</div>
					</div>
				</div>
			</div>
		}
	</div>
}
