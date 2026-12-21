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
	const slots = computed(() =>
		[0, 1, 2, 3, 4, 5].map((index) => {
			const active = focused && Math.min(caret, 5) === index;
			return { index, char: value[index] ?? '', active, fakeCaret: active && !value[index] };
		}),
	);

	<div>
		<label data-slot="label" class={labelClass()} for={fieldId}>{label}</label>
		<div data-input-otp-container="true" style="position:relative;cursor:text;user-select:none;-webkit-user-select:none;pointer-events:none;--root-height:40px" class="flex items-center gap-2 has-disabled:opacity-50">
			<div data-slot="input-otp-group" class="flex items-center">
				@for (const slot of slots.slice(0, 3); key slot.index) {
					<div data-slot="input-otp-slot" class={slot.active ? activeClass : slotClass}>
						{slot.char}
						@if (slot.fakeCaret) {
							<div class="pointer-events-none absolute inset-0 flex items-center justify-center">
								<div class="animate-caret-blink bg-foreground h-4 w-px duration-1000"></div>
							</div>
						}
					</div>
				}
			</div>
			<div data-slot="input-otp-separator" class="flex-1"></div>
			<div data-slot="input-otp-group" class="flex items-center">
				@for (const slot of slots.slice(3); key slot.index) {
					<div data-slot="input-otp-slot" class={slot.active ? activeClass : slotClass}>
						{slot.char}
						@if (slot.fakeCaret) {
							<div class="pointer-events-none absolute inset-0 flex items-center justify-center">
								<div class="animate-caret-blink bg-foreground h-4 w-px duration-1000"></div>
							</div>
						}
					</div>
				}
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
					value={value}
					onInput={(event) => {
						const input = event.target as HTMLInputElement;
						const next = input.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6);
						if (next !== input.value) input.value = next;
						value = next;
						caret = input.selectionStart ?? next.length;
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
