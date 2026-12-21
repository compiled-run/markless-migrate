// What the original's actions get from Conform's parseWithZod: empty fields read as missing and "on" as true,
// and its replies: `{ result: { status, error } }` with each field's messages and the form's under "".
import type { z } from 'zod';
import { data } from './http.ts';

export type Errors = Record<string, string[]>;

export function formValues(formData: FormData, booleans: readonly string[] = []) {
	const values: Record<string, unknown> = {};
	for (const [name, value] of formData) {
		if (typeof value !== 'string' || value === '') continue;
		values[name] = booleans.includes(name) ? value === 'on' : value;
	}
	return values;
}

export async function parseForm<S extends z.ZodTypeAny>(formData: FormData, schema: S, booleans: readonly string[] = []) {
	const result = await schema.safeParseAsync(formValues(formData, booleans));
	if (result.success) return { success: true as const, value: result.data as z.output<S> };
	const errors: Errors = {};
	for (const issue of result.error.issues) (errors[issue.path.join('.')] ??= []).push(issue.message);
	return { success: false as const, errors };
}

export function reply(errors: Errors, status = 400) {
	return data({ result: { status: 'error', error: errors } }, { status });
}
