// How the original's Conform forms behave in the browser, for the port's forms: validate with the same zod schema
// on submit and, after the first submit, on every blur; send the form as a POST to its own address; on a redirect
// go there in place, otherwise show the server's errors.
import type { z } from 'zod';
import { go, submitting } from './progress.ts';

/** Each field's messages by name; the form's own (Conform's "") under `form`. */
export type FieldErrors = Record<string, string[]>;
const keyOf = (path: string) => (path === '' ? 'form' : path);
export type Reply = { status: 'error' | 'success'; error?: Record<string, string[] | null> | null };

export function errorsOf(error: z.ZodError | undefined): FieldErrors {
	const errors: FieldErrors = {};
	for (const issue of error?.issues ?? []) {
		const key = keyOf(issue.path.join('.'));
		(errors[key] ??= []).push(issue.message);
	}
	return errors;
}

/** The form's fields as Conform reads them: empty strings as missing, checkboxes as booleans when `on`. */
export function valuesOf(form: HTMLFormElement): Record<string, unknown> {
	const values: Record<string, unknown> = {};
	for (const [name, value] of new FormData(form)) {
		if (typeof value !== 'string' || value === '') continue;
		values[name] = value;
	}
	for (const input of Array.from(form.querySelectorAll<HTMLInputElement>('input[type=checkbox][name]'))) {
		if (input.checked) values[input.name] = true;
		else delete values[input.name];
	}
	return values;
}

export function validate(form: HTMLFormElement, schema: z.ZodTypeAny): FieldErrors {
	const result = schema.safeParse(valuesOf(form));
	return result.success ? {} : errorsOf(result.error);
}

export const hasErrors = (errors: FieldErrors) => Object.values(errors).some((list) => list.length > 0);

function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/**
 * The original's GeneralErrorBoundary for a save the server failed on. It stands where the nearest route with an error page of its own
 * stood: a note beside the list, a page under the header, and for the settings and onboarding pages, which have none, everything.
 */
function showError(form: HTMLFormElement, message: string) {
	const box = document.createElement('div');
	box.className = 'text-h2 container flex items-center justify-center p-20';
	box.append(Object.assign(document.createElement('p'), { textContent: message }));
	const held = /^\/(settings|onboarding)\b/.test(location.pathname) ? null : form.closest('main .col-span-3, .flex-1.flex-col');
	const place = held ?? document.body;
	// Hidden, not taken out: the page may still be waking up, and looks its elements up.
	for (const child of place.children) (child as HTMLElement).hidden = true;
	place.append(box);
}

/** `fetcher`: the original sends this form with a fetcher, which its progress bar does not follow. */
export type SendOptions = { readonly fetcher?: boolean };

/** Sends the form; resolves with the server's errors, or with null once it has moved to the page a redirect named. */
export async function send(form: HTMLFormElement, submitter: HTMLElement | null, { fetcher = false }: SendOptions = {}): Promise<FieldErrors | null> {
	const formData = new FormData(form, submitter as HTMLButtonElement | null);
	// As the original's router: urlencoded unless the form asks for multipart.
	const body = form.enctype === 'multipart/form-data' ? formData : new URLSearchParams(formData as unknown as Record<string, string>);
	const action = form.getAttribute('action') ?? location.pathname + location.search;
	const sent = fetch(action, { method: 'POST', body, headers: { accept: 'application/json' } });
	const response = await (fetcher ? sent : submitting(sent));
	const text = await response.text();
	const json = parsed(text) as { redirect?: string; result?: Reply } | null;
	if (json?.redirect) {
		await go(json.redirect);
		return null;
	}
	if (!response.ok && !json?.result) {
		showError(form, response.status === 500 ? 'Unexpected Server Error' : `${response.status} ${text}`);
		return null;
	}
	const errors: FieldErrors = {};
	for (const [key, list] of Object.entries(json?.result?.error ?? {})) if (list?.length) errors[keyOf(key)] = list;
	return errors;
}

/** A plain form of the original's router (sign out): posted in place, then the page its redirect names. */
export async function postInPlace(event: SubmitEvent) {
	event.preventDefault();
	await send(event.target as HTMLFormElement, event.submitter);
}

export type FormState = { readonly errors: FieldErrors; readonly status: 'idle' | 'sending' | 'pending' | 'error' };

/** The original's StatusButton (spin-delay): a save shows its spinner once it has taken 400 ms. Returns how to call it off. */
export function spinLater(spin: () => void) {
	const timer = setTimeout(spin, 400);
	return () => clearTimeout(timer);
}

/**
 * A Conform form's submit: validate, send, show the server's answer. 'sending' is a save under way, 'pending' one long
 * enough for the spinner.
 */
export async function submitForm(
	event: SubmitEvent,
	schema: z.ZodTypeAny | null,
	update: (next: FormState) => void,
	options: SendOptions = {},
) {
	event.preventDefault();
	const form = event.target as HTMLFormElement;
	form.dataset.submitted = 'true';
	if (schema) {
		const found = validate(form, schema);
		if (hasErrors(found)) {
			update({ errors: found, status: 'error' });
			focusFirstInvalid(form, found);
			return;
		}
	}
	update({ errors: {}, status: 'sending' });
	const calledOff = spinLater(() => update({ errors: {}, status: 'pending' }));
	const result = await send(form, event.submitter, options).finally(calledOff);
	if (!result) return;
	update({ errors: result, status: hasErrors(result) ? 'error' : 'idle' });
	focusFirstInvalid(form, result);
}

/**
 * Conform's shouldRevalidate 'onBlur': once a form has been submitted, the field leaving focus is validated again
 * and only its own messages change. Returns the form's errors with that field's replaced, or null when nothing changes.
 */
export function revalidate(event: FocusEvent, schema: z.ZodTypeAny, current: FieldErrors): FieldErrors | null {
	const target = event.target as HTMLInputElement;
	const form = target.form ?? target.closest('form');
	if (!form?.dataset.submitted || !target.name) return null;
	const found = validate(form, schema);
	const next = { ...current };
	if (found[target.name]?.length) next[target.name] = found[target.name]!;
	else delete next[target.name];
	return next;
}

/** Conform moves focus to the first field the errors name, in the form's order. */
export function focusFirstInvalid(form: HTMLFormElement, errors: FieldErrors) {
	for (const element of Array.from(form.elements) as HTMLElement[]) {
		const name = (element as HTMLInputElement).name;
		if (!name || !errors[name]?.length || (element as HTMLInputElement).type === 'hidden') continue;
		const target = (element as HTMLInputElement).type === 'checkbox' ? form.querySelector<HTMLElement>(`#${CSS.escape(element.id || `${form.id}-${name}`)}`) ?? element : element;
		target.focus();
		return;
	}
}
