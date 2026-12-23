// What a form holds, and what is wrong with it before anything is sent (the original's react-hook-form rules).
import { t } from './i18n.ts';

export type Errors = Record<string, string>;
export type Rules = Record<string, (value: string) => string | false | undefined>;

export function formValues(event: Event): Record<string, string> {
	return Object.fromEntries(new FormData(event.currentTarget as HTMLFormElement)) as Record<string, string>;
}

/** Tells a field that is more than an <input> that its form was reset. */
export function onReset(field: HTMLElement): () => void {
	const form = field.closest('form');
	const tell = () => field.dispatchEvent(new CustomEvent('reset'));
	form?.addEventListener('reset', tell);
	return () => form?.removeEventListener('reset', tell);
}

/** Copies what the field around a button holds. */
export async function copyFrom(button: HTMLElement): Promise<void> {
	const field = button.closest('[role=group]')?.querySelector<HTMLInputElement>('input:not([hidden]), textarea:not([hidden])');
	await navigator.clipboard.writeText(field?.value ?? '');
}

/** A dialog's form starts clean each time the dialog opens. */
export const cleanWhen = (open: boolean) => (form: HTMLFormElement) => ({ update: (now: boolean) => now && form.reset() });

export const passwordRule = (needed: boolean) => (value: string) => (needed && required(value)) || (!!value && value.length < 8 && t('message.min-password-length', { n: '8' }));
export const required = (value: string) => !value.trim() && t('label.required');

export function check(values: Record<string, string>, rules: Rules): Errors | null {
	const errors: Errors = {};
	for (const [name, rule] of Object.entries(rules)) {
		const error = rule(values[name] ?? '');
		if (error) errors[name] = error;
	}
	return Object.keys(errors).length ? errors : null;
}
