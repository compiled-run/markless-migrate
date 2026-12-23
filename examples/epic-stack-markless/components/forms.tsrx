import { computed, state } from '@markless/core';
import sprite from '../assets/sprite.svg?url';
import { buttonClass, cn, inputClass, labelClass, textareaClass, type ButtonSize, type ButtonVariant } from '../lib/ui.ts';

/**
 * The original's form parts (app/components/forms.tsx with Conform's field props, ui/status-button.tsx,
 * ui/checkbox.tsx, remix-utils' HoneypotInputs). Each field's id is `<form id>-<name>`, as Conform names it, and its
 * errors are listed under it with the id `<field id>-error`.
 */

export function Field({
	form,
	name,
	label,
	type = 'text',
	errors,
	class: className,
	inputClass: extraInputClass,
	required = false,
	minlength,
	maxlength,
	autofocus = false,
	autocomplete,
	readonly = false,
	id,
}: {
	readonly form: string;
	readonly name: string;
	readonly label: string;
	readonly type?: string;
	readonly errors: readonly string[];
	readonly class?: string;
	readonly inputClass?: string;
	readonly required?: boolean;
	readonly minlength?: number;
	readonly maxlength?: number;
	readonly autofocus?: boolean;
	readonly autocomplete?: string;
	readonly readonly?: boolean;
	readonly id?: string;
}) @{
	const fieldId = id ?? `${form}-${name}`;

	<div class={className}>
		<label data-slot="label" class={labelClass()} for={fieldId}>{label}</label>
		<input
			data-slot="input"
			type={type}
			class={inputClass(extraInputClass)}
			id={fieldId}
			aria-invalid={errors.length ? 'true' : undefined}
			aria-describedby={errors.length ? `${fieldId}-error` : undefined}
			required={required}
			form={form}
			minlength={minlength}
			maxlength={maxlength}
			autofocus={autofocus}
			autocomplete={autocomplete}
			readonly={readonly}
			name={name}
		/>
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

/** A Field the page fills in (the settings forms' current values). */
export function ValueField({
	form,
	name,
	label,
	type = 'text',
	errors,
	class: className,
	inputClass: extraInputClass,
	required = false,
	minlength,
	maxlength,
	autofocus = false,
	autocomplete,
	value,
	readonly = false,
	id,
}: {
	readonly form: string;
	readonly name: string;
	readonly label: string;
	readonly type?: string;
	readonly errors: readonly string[];
	readonly class?: string;
	readonly inputClass?: string;
	readonly required?: boolean;
	readonly minlength?: number;
	readonly maxlength?: number;
	readonly autofocus?: boolean;
	readonly autocomplete?: string;
	readonly value?: string;
	readonly readonly?: boolean;
	readonly id?: string;
}) @{
	const fieldId = id ?? `${form}-${name}`;

	<div class={className}>
		<label data-slot="label" class={labelClass()} for={fieldId}>{label}</label>
		<input
			data-slot="input"
			type={type}
			class={inputClass(extraInputClass)}
			id={fieldId}
			aria-invalid={errors.length ? 'true' : undefined}
			aria-describedby={errors.length ? `${fieldId}-error` : undefined}
			required={required}
			form={form}
			minlength={minlength}
			maxlength={maxlength}
			autofocus={autofocus}
			autocomplete={autocomplete}
			readonly={readonly}
			name={name}
			value={value}
		/>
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

export function TextareaField({
	form,
	name,
	label,
	errors,
	class: className,
	required = false,
	minlength,
	maxlength,
	value,
}: {
	readonly form: string;
	readonly name: string;
	readonly label: string;
	readonly errors: readonly string[];
	readonly class?: string;
	readonly required?: boolean;
	readonly minlength?: number;
	readonly maxlength?: number;
	readonly value?: string;
}) @{
	const fieldId = `${form}-${name}`;

	<div class={className}>
		<label data-slot="label" class={labelClass()} for={fieldId}>{label}</label>
		<textarea
			data-slot="textarea"
			class={textareaClass()}
			id={fieldId}
			aria-invalid={errors.length ? 'true' : undefined}
			aria-describedby={errors.length ? `${fieldId}-error` : undefined}
			required={required}
			form={form}
			minlength={minlength}
			maxlength={maxlength}
			name={name}
			value={value}
		></textarea>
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

/** The original's CheckboxField: a Radix checkbox (a button with role checkbox) and the hidden input it submits. */
export function CheckboxField({
	form,
	name,
	label,
	errors,
	required = false,
}: {
	readonly form: string;
	readonly name: string;
	readonly label: string;
	readonly errors: readonly string[];
	readonly required?: boolean;
}) @{
	let checked = state(false);
	const fieldId = `${form}-${name}`;

	<div>
		<div class="flex gap-2">
			<button
				type="button"
				role="checkbox"
				aria-checked={checked ? 'true' : 'false'}
				aria-required={required ? 'true' : undefined}
				data-state={checked ? 'checked' : 'unchecked'}
				value="on"
				data-slot="checkbox"
				class="peer border-primary ring-offset-background focus-visible:ring-ring data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground size-4 shrink-0 rounded-sm border focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50"
				id={fieldId}
				aria-invalid={errors.length ? 'true' : undefined}
				aria-describedby={errors.length ? `${fieldId}-error` : undefined}
				onClick={(event) => {
					checked = !checked;
					const input = (event.target as HTMLElement).closest('button')?.nextElementSibling as HTMLInputElement | null;
					if (input) {
						input.checked = checked;
						// Radix's hidden "bubble input" announces the change with a plain (non-activating) click event.
						input.dispatchEvent(new Event('click', { bubbles: true }));
					}
				}}
				onKeyDown={(event) => {
					if (event.key === 'Enter') event.preventDefault();
				}}
			>
				@if (checked) {
					<span data-state="checked" data-slot="checkbox-indicator" class="flex items-center justify-center text-current" style="pointer-events: none;">
						<svg viewBox="0 0 8 8">
							<path d="M1,4 L3,6 L7,2" stroke="currentcolor" stroke-width="1" fill="none"></path>
						</svg>
					</span>
				}
			</button>
			<input
				type="checkbox"
				aria-hidden="true"
				form={form}
				tabindex="-1"
				style="position:absolute;pointer-events:none;opacity:0;margin:0;transform:translateX(-100%);width:16px;height:16px"
				name={name}
				value="on"
				checked={checked}
				required={required}
			/>
			<label for={fieldId} class="text-body-xs text-muted-foreground self-center">{label}</label>
		</div>
		<div class="px-4 pt-1 pb-3">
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

/** The original's ErrorList for a whole form (Conform's form errors), or nothing when there are none. */
export function FormErrors({ id, errors }: { readonly id: string; readonly errors: readonly string[] }) @{
	<>
		@if (errors.length) {
			<ul id={id} class="flex flex-col gap-1">
				@for (const error of errors; key error) {
					<li class="text-foreground-destructive text-[10px]">{error}</li>
				}
			</ul>
		}
	</>
}

/** The original's StatusButton: the label, then a spinner, a check or a cross for the form's state. */
export function StatusButton({
	status,
	label,
	class: className,
	variant,
	size,
	type = 'submit',
	name,
	value,
	form,
	id,
	disables = false,
}: {
	readonly status: 'idle' | 'sending' | 'pending' | 'success' | 'error';
	readonly label: string;
	readonly class?: string;
	readonly variant?: ButtonVariant;
	readonly size?: ButtonSize;
	readonly type?: 'button' | 'submit' | 'reset';
	readonly name?: string;
	readonly value?: string;
	readonly form?: string;
	readonly id?: string;
	/** The button takes no press while its form is sent (the original's settings forms leave it live). */
	readonly disables?: boolean;
}) @{
	const busy = computed(() => disables && (status === 'sending' || status === 'pending'));

	<button
		data-slot="button"
		class={buttonClass(variant, size, cn('flex justify-center gap-4', className))}
		type={type}
		name={name}
		value={value}
		form={form}
		id={id}
		disabled={busy}
	>
		<div>{label}</div>
		@if (status === 'pending') {
			<div role="status" class="inline-flex size-6 items-center justify-center">
				<svg class="size-[1em] inline self-center animate-spin">
					<title>loading</title>
					<use href={`${sprite}#update`} />
				</svg>
			</div>
		} @else if (status === 'success') {
			<div role="status" class="inline-flex size-6 items-center justify-center">
				<svg class="size-[1em] inline self-center">
					<title>success</title>
					<use href={`${sprite}#check`} />
				</svg>
			</div>
		} @else if (status === 'error') {
			<div role="status" class="bg-destructive inline-flex size-6 items-center justify-center rounded-full">
				<svg class="size-[1em] inline self-center text-destructive-foreground">
					<title>error</title>
					<use href={`${sprite}#cross-1`} />
				</svg>
			</div>
		}
	</button>
}

/** remix-utils' HoneypotInputs: a hidden field bots fill in and a signed timestamp. */
export function HoneypotInputs({ nameFieldName, validFromFieldName, encryptedValidFrom }: {
	readonly nameFieldName: string;
	readonly validFromFieldName: string | null;
	readonly encryptedValidFrom: string;
}) @{
	<div id={`${nameFieldName}_wrap`} class="__honeypot_inputs" aria-hidden="true">
		<label for={nameFieldName}>Please leave this field blank</label>
		<input id={nameFieldName} type="text" autocomplete="nope" tabindex="-1" name={nameFieldName} value="" />
		@if (validFromFieldName && encryptedValidFrom) {
			<>
				<label for={validFromFieldName}>Please leave this field blank</label>
				<input id={validFromFieldName} type="text" readonly autocomplete="off" tabindex="-1" name={validFromFieldName} value={encryptedValidFrom} />
			</>
		}
	</div>
}
