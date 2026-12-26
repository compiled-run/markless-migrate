// What a submitted contact form (components/contact-form.tsui) describes.
import type { Row } from './data.ts';
import { field, rowsOf } from './forms.ts';

/** The record a submitted contact form describes (empty email and phone rows dropped). */
export function contactFromForm(form: HTMLFormElement): Row {
	const list = (name: string, part: string) =>
		rowsOf(form, name).flatMap((row) => (row[part]!.trim() ? [{ [part]: row[part]!.trim(), type: row.type || 'Work' }] : []));
	const company = field(form, 'company_id');
	const sales = field(form, 'sales_id');
	return {
		gender: field(form, 'gender') || null,
		first_name: field(form, 'first_name'),
		last_name: field(form, 'last_name'),
		title: field(form, 'title') || null,
		company_id: company ? Number(company) : null,
		email_jsonb: list('email_jsonb', 'email'),
		phone_jsonb: list('phone_jsonb', 'number'),
		linkedin_url: field(form, 'linkedin_url') || null,
		background: field(form, 'background') || null,
		has_newsletter: (form.elements.namedItem('has_newsletter') as HTMLInputElement).checked,
		sales_id: sales ? Number(sales) : null,
	};
}


/** The checks a contact form makes on submit: the names, shown by the inputs (event `contactcheck` on
 * `[data-contact-inputs=formId]`); the record when they are there. */
export function checkContact(form: HTMLFormElement, formId: string): Row | null {
	const missing = ['first_name', 'last_name'].filter((n) => !field(form, n).trim());
	document.querySelector(`[data-contact-inputs="${formId}"]`)?.dispatchEvent(new CustomEvent('contactcheck', { detail: missing }));
	return missing.length ? null : contactFromForm(form);
}
