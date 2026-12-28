// Small helpers the port's forms share: datetime-local values in the visitor's time zone, as ra-core's DateTimeInput
// writes and reads them, and the value of a named field.
import { wall } from './zone.ts';

const pad = (n: number) => String(n).padStart(2, '0');

/** ra-core's DateTimeInput value: local `YYYY-MM-DDTHH:mm`. */
export function toLocalInput(value: string | Date | null | undefined): string {
	if (!value) return '';
	const d = wall(value);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The ISO 8601 UTC time a datetime-local value names, or null. */
export function fromLocalInput(value: string): string | null {
	if (!value) return null;
	const d = new Date(value);
	return Number.isNaN(d.valueOf()) ? null : d.toISOString();
}

/** What a control that is no field of its own keeps its value in (a select, a picker, a switch): under `data-name`, as Base UI's have no
 * name either, so a form sent by the browser is without it. */
export const keptIn = (form: ParentNode, name: string): HTMLInputElement | null => form.querySelector(`[data-name="${name}"]:is(:not([type="radio"]), :checked)`);

export function field(form: HTMLFormElement, name: string): string {
	const el = (form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null) ?? keptIn(form, name);
	return el?.value ?? '';
}
const nameOf = (field: HTMLInputElement) => field.name || (field.dataset.name ?? '');

/** What each row of a list holds, in order: its fields by the last part of their names (`email` of `email_jsonb.0.email`; the
 * whole row's text is `text`). */
export function rowsOf(form: HTMLFormElement, list: string): Record<string, string>[] {
	return [...form.querySelectorAll(`[data-list="${list}"] > li`)].map((row) =>
		Object.fromEntries([...row.querySelectorAll<HTMLInputElement>(`input:is([name^="${list}."], [data-name^="${list}."])`)].map((el) => [nameOf(el).split('.')[2] ?? 'text', el.value])),
	);
}

/** Sets a SelectField's value from outside (a contact's status, changed elsewhere). */
export function setSelect(id: string, value: string): void {
	document.querySelector(`[data-select-field="${id}"]`)?.dispatchEvent(new CustomEvent('selectset', { detail: value }));
}

/** What is wrong in a form: the message, by the field's name. */
export type Wrong = Readonly<Record<string, string>>;

/** As the form library checks: once a form has been sent, a field is looked at again with each change of it, and only that field. */
export function checkedAgain(wrong: Wrong, name: string, now: Wrong): Wrong {
	if (wrong[name] === now[name]) return wrong;
	const { [name]: _, ...rest } = wrong;
	return now[name] ? { ...rest, [name]: now[name] } : rest;
}

const URL_PATTERN = /^(http:\/\/www\.|https:\/\/www\.|http:\/\/|https:\/\/)?[a-z0-9]+([-.]{1}[a-z0-9]+)*\.[a-z]{2,63}(:[0-9]{1,5})?(\/.*)?$/i;
const LINKEDIN = /^http(?:s)?:\/\/(?:www\.)?linkedin.com\//;
// ra-core's `email()`.
const EMAIL = /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
export const urlError = (url: string): string => (!url || URL_PATTERN.test(url) ? '' : 'Must be a valid URL');
export const emailError = (email: string): string => (!email || EMAIL.test(email) ? '' : 'Must be a valid email');
/** misc/isLinkedInUrl.ts */
export const linkedinError = (url: string): string => {
	if (!url) return '';
	try {
		return LINKEDIN.test(new URL(url).href) ? '' : 'URL must be from linkedin.com';
	} catch {
		return 'Must be a valid URL';
	}
};
/** What is said at a field whose name is only known as it is drawn: a row's. */
export const saidAt = (wrong: Wrong, name: string): string => wrong[name] ?? '';
/** What a check of each named field found, without those that are fine. */
export const wrongOf = (checks: readonly (readonly [name: string, message: string])[]): Wrong => Object.fromEntries(checks.filter(([, message]) => message));
/** The check of each row of a list, by the name of its field. */
export const rowChecks = (form: HTMLFormElement, list: string, part: string, check: (value: string) => string) =>
	[...form.querySelectorAll<HTMLInputElement>(`[data-list="${list}"] > li input[name^="${list}."]`)].filter((field) => field.name.split('.')[2] === (part || undefined)).map((field) => [field.name, check(field.value)] as const);
/** acrm/sales/SalesInputs.tsx: both names and an address that is one. */
export const saleErrors = (form: HTMLFormElement): Wrong => wrongOf([...['first_name', 'last_name', 'email'].map((name) => [name, field(form, name) ? '' : 'Required'] as const), ...(field(form, 'email') ? [['email', emailError(field(form, 'email'))] as const] : [])]);
