// What a form holds, and what is wrong with it before anything is sent (the original's react-hook-form rules).
import { t } from './i18n.ts';

export type Errors = Record<string, string>;
export type Rules = Record<string, (value: string) => string | false | undefined>;

export function formValues(event: Event): Record<string, string> {
	return Object.fromEntries(new FormData(event.currentTarget as HTMLFormElement)) as Record<string, string>;
}

export const required = (value: string) => !value.trim() && t('label.required');

export function check(values: Record<string, string>, rules: Rules): Errors | null {
	const errors: Errors = {};
	for (const [name, rule] of Object.entries(rules)) {
		const error = rule(values[name] ?? '');
		if (error) errors[name] = error;
	}
	return Object.keys(errors).length ? errors : null;
}
