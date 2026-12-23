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

export function field(form: HTMLFormElement, name: string): string {
	const el = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
	return el?.value ?? '';
}

/** What each row of a list holds, in order: its fields by the last part of their names (`email` of `email_jsonb.0.email`; the
 * whole row's text is `text`). */
export function rowsOf(form: HTMLFormElement, list: string): Record<string, string>[] {
	return [...form.querySelectorAll(`[data-list="${list}"] > li`)].map((row) =>
		Object.fromEntries([...row.querySelectorAll<HTMLInputElement>(`input[name^="${list}."]`)].map((el) => [el.name.split('.')[2] ?? 'text', el.value])),
	);
}

/** Sets a SelectField's value from outside (a contact's status, changed elsewhere). */
export function setSelect(id: string, value: string): void {
	document.querySelector(`[data-select-field="${id}"]`)?.dispatchEvent(new CustomEvent('selectset', { detail: value }));
}
