// A form's fields, as the original's kit draws them: label, box, and the message when the form refused the value.
import { state } from '@markless/core';
import { areaBox, button, fieldArea, fieldBox, fieldInput, label as labelLook } from '../lib/ui.ts';
import { focusFirst } from '../lib/behaviors.ts';
import { EyeIcon, EyeSlashIcon } from './icons.tsrx';
import { Spinner } from './loading.tsrx';

type FieldProps = {
	name: string;
	label: string;
	value?: string;
	error?: string;
	test?: string;
	type?: string;
	placeholder?: string;
	autocomplete?: string;
	autofocus?: boolean;
	readonly?: boolean;
	disabled?: boolean;
	description?: string;
};

export function TextField({ name, label, value = '', error = '', test, type = 'text', placeholder, autocomplete = 'off', autofocus = false, readonly = false, disabled = false, description = '' }: FieldProps) @{
	<div data-test={test} class="flex flex-col gap-2">
		<label for={`field-${name}`} data-slot="label" class={labelLook}>{label}</label>
		<div data-slot="input-group" role="group" class={fieldBox}>
			<input id={`field-${name}`} name={name} type={type} value={value} class={fieldInput} placeholder={placeholder} autocomplete={autocomplete} autofocus={autofocus} readonly={readonly} disabled={disabled} aria-invalid={error ? 'true' : undefined} aria-describedby={`field-${name}-error`} attach={focusFirst} />
		</div>
		<span class="text-sm text-fg-muted" hidden={!description}>{description}</span>
		<span id={`field-${name}-error`} role="alert" class="text-sm text-status-error" hidden={!error}>{error}</span>
	</div>
}

export function PasswordField({ name, label, error = '', test, autocomplete = 'current-password' }: FieldProps) @{
	let shown = state(false);
	<div data-test={test} class="flex flex-col gap-2">
		<label for={`field-${name}`} data-slot="label" class={labelLook}>{label}</label>
		<div data-slot="input-group" role="group" class={fieldBox}>
			<input id={`field-${name}`} name={name} type={shown ? 'text' : 'password'} aria-label={label} class={fieldInput} autocomplete={autocomplete} aria-invalid={error ? 'true' : undefined} aria-describedby={`field-${name}-error`} />
			<div role="group" class="flex h-auto shrink-0 cursor-text select-none items-center justify-center gap-2 text-sm font-medium text-fg-muted order-last pe-3 py-0 has-[>button]:-me-1.5">
				<button type="button" aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} class={button('quiet', 'icon-xs')} onClick={() => (shown = !shown)}>
					<span class="inline-flex items-center justify-center shrink-0" hidden={shown}><EyeIcon /></span>
					<span class="inline-flex items-center justify-center shrink-0" hidden={!shown}><EyeSlashIcon /></span>
				</button>
			</div>
		</div>
		<span id={`field-${name}-error`} role="alert" class="text-sm text-status-error" hidden={!error}>{error}</span>
	</div>
}

export function TextArea({ name, label, value = '', error = '', test, readonly = false, placeholder }: FieldProps) @{
	<div data-test={test} class="flex flex-col gap-2">
		<label for={`field-${name}`} data-slot="label" class={labelLook}>{label}</label>
		<div data-slot="input-group" role="group" class={areaBox}>
			<textarea id={`field-${name}`} name={name} class={fieldArea} readonly={readonly} placeholder={placeholder} value={value}></textarea>
		</div>
		<span role="alert" class="text-sm text-status-error" hidden={!error}>{error}</span>
	</div>
}

/** What the server said when it refused the whole form. */
export function FormError({ text }: { text: string }) @{
	<div data-slot="alert" role="alert" hidden={!text} class="relative w-full rounded-lg border px-4 py-3 text-sm border-status-error bg-surface text-status-error">
		<div data-slot="alert-title" class="min-h-4 font-medium tracking-tight">{text}</div>
	</div>
}

export function SubmitButton({ text, busy = false, disabled = false, grow = false, variant = 'primary' }: { text: string; busy?: boolean; disabled?: boolean; grow?: boolean; variant?: 'primary' | 'danger' }) @{
	<button type="submit" data-slot="loading-button" data-test="button-submit" aria-busy={busy} disabled={busy || disabled} class={button(variant)} style={grow ? 'flex:1' : undefined}>
		<span class="inline-flex items-center justify-center shrink-0" hidden={!busy}><Spinner size="w-4 h-4" /></span>
		{text}
	</button>
}
