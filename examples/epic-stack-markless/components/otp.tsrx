import { computed, state } from '@markless/core';
import { labelClass } from '../lib/ui.ts';

const slotClass =
	'border-input relative flex size-10 items-center justify-center border-y border-r text-base transition-all first:rounded-l-md first:border-l last:rounded-r-md md:text-sm';
const activeClass = `${slotClass} ring-ring ring-offset-background z-10 ring-2`;
const inputStyle =
	'position:absolute;inset:0;width:100%;height:100%;display:flex;text-align:left;opacity:1;color:transparent;pointer-events:all;background:transparent;caret-color:transparent;border:0 solid transparent;outline:0 solid transparent;box-shadow:none;line-height:1;letter-spacing:-.5em;font-size:var(--root-height);font-family:monospace;font-variant-numeric:tabular-nums';

/**
 * The original's OTPField (app/components/forms.tsx over input-otp): one transparent text input over six slots that
 * show its characters, the slot at the caret ringed, a blinking caret in it while it is empty.
 */
export function OTPField({ form, name, label, initial, errors }: {
	readonly form: string;
	readonly name: string;
	readonly label: string;
	readonly initial: string;
	readonly errors: readonly string[];
}) @{
	let value = state(initial);
	let focused = state(false);
	let caret = state(initial.length);
	const fieldId = `${form}-${name}`;
	const active = computed(() => (focused ? Math.min(caret, 5) : -1));

	<div>
		<label data-slot="label" class={labelClass()} for={fieldId}>{label}</label>
		<div data-input-otp-container="true" style="position:relative;cursor:text;user-select:none;-webkit-user-select:none;pointer-events:none;--root-height:40px" class="flex items-center gap-2 has-disabled:opacity-50">
			<div data-slot="input-otp-group" class="flex items-center">
				<div data-slot="input-otp-slot" class={active === 0 ? activeClass : slotClass}>
					{value[0] ?? ''}
					@if (active === 0 && !value[0]) {
						<div class="pointer-events-none absolute inset-0 flex items-center justify-center">
							<div class="animate-caret-blink bg-foreground h-4 w-px duration-1000"></div>
						</div>
					}
				</div>
				<div data-slot="input-otp-slot" class={active === 1 ? activeClass : slotClass}>
					{value[1] ?? ''}
					@if (active === 1 && !value[1]) {
						<div class="pointer-events-none absolute inset-0 flex items-center justify-center">
							<div class="animate-caret-blink bg-foreground h-4 w-px duration-1000"></div>
						</div>
					}
				</div>
				<div data-slot="input-otp-slot" class={active === 2 ? activeClass : slotClass}>
					{value[2] ?? ''}
					@if (active === 2 && !value[2]) {
						<div class="pointer-events-none absolute inset-0 flex items-center justify-center">
							<div class="animate-caret-blink bg-foreground h-4 w-px duration-1000"></div>
						</div>
					}
				</div>
			</div>
			<div data-slot="input-otp-separator" class="flex-1"></div>
			<div data-slot="input-otp-group" class="flex items-center">
				<div data-slot="input-otp-slot" class={active === 3 ? activeClass : slotClass}>
					{value[3] ?? ''}
					@if (active === 3 && !value[3]) {
						<div class="pointer-events-none absolute inset-0 flex items-center justify-center">
							<div class="animate-caret-blink bg-foreground h-4 w-px duration-1000"></div>
						</div>
					}
				</div>
				<div data-slot="input-otp-slot" class={active === 4 ? activeClass : slotClass}>
					{value[4] ?? ''}
					@if (active === 4 && !value[4]) {
						<div class="pointer-events-none absolute inset-0 flex items-center justify-center">
							<div class="animate-caret-blink bg-foreground h-4 w-px duration-1000"></div>
						</div>
					}
				</div>
				<div data-slot="input-otp-slot" class={active === 5 ? activeClass : slotClass}>
					{value[5] ?? ''}
					@if (active === 5 && !value[5]) {
						<div class="pointer-events-none absolute inset-0 flex items-center justify-center">
							<div class="animate-caret-blink bg-foreground h-4 w-px duration-1000"></div>
						</div>
					}
				</div>
			</div>
			<div style="position:absolute;inset:0;pointer-events:none">
				<input
					autocomplete="one-time-code"
					data-slot="input-otp"
					class="disabled:cursor-not-allowed"
					id={fieldId}
					aria-invalid={errors.length ? 'true' : undefined}
					aria-describedby={errors.length ? `${fieldId}-error` : undefined}
					required
					form={form}
					type="text"
					minlength="6"
					autofocus
					data-input-otp="true"
					data-input-otp-placeholder-shown={value ? undefined : 'true'}
					inputmode="text"
					pattern="^[a-zA-Z0-9]+$"
					style={inputStyle}
					maxlength="6"
					name={name}
					value={initial}
					attach={(input) => {
						// input-otp widens the input past the last slot and clips that part once it runs.
						input.style.width = 'calc(100% + 40px)';
						input.style.clipPath = 'inset(0px 40px 0px 0px)';
					}}
					onInput={(event) => {
						const input = event.target as HTMLInputElement;
						// As input-otp: an edit that would put in any other character is refused whole, the caret then at the end.
						if (input.value && !/^[a-zA-Z0-9]+$/.test(input.value)) {
							input.value = value;
							caret = value.length;
							return;
						}
						value = input.value.slice(0, 6);
						caret = input.selectionStart ?? value.length;
					}}
					onFocus={(event) => {
						focused = true;
						caret = (event.target as HTMLInputElement).selectionStart ?? value.length;
					}}
					onBlur={() => (focused = false)}
					onKeyUp={(event) => (caret = (event.target as HTMLInputElement).selectionStart ?? value.length)}
					onClick={(event) => (caret = (event.target as HTMLInputElement).selectionStart ?? value.length)}
				/>
			</div>
		</div>
		<div class="min-h-[32px] px-4 pt-1 pb-3">
			@if (errors.length) {
				<ul id={`${fieldId}-error`} class="flex flex-col gap-1">
					@for (const error of errors; key error) {
						<li class="text-foreground-destructive text-[10px]">{error}</li>
					}
				</ul>
			}
		</div>
	</div>
}
