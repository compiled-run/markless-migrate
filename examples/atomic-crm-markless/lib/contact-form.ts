// What a submitted contact form (components/contact-form.tsui, contact-sheet.tsui, mobile/contact-edit-sheet.tsui) describes, and its
// checks (acrm/contacts/ContactInputs.tsx: both names and the account manager required, email addresses, a LinkedIn URL).
import type { Row } from './data.ts';
import { emailError, field, linkedinError, rowChecks, rowsOf, wrongOf, type Wrong } from './forms.ts';

/** The record a submitted contact form describes, as contactModel.ts cleans it: rows without a text are dropped, a list
 * without rows is null. */
function contactFromForm(form: HTMLFormElement): Row {
	const list = (name: string, part: string) => {
		const rows = rowsOf(form, name).flatMap((row) => (row[part] ? [{ [part]: row[part], type: row.type || null }] : []));
		return rows.length ? rows : null;
	};
	const company = field(form, 'company_id');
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
		sales_id: Number(field(form, 'sales_id')),
	};
}

export const contactErrors = (form: HTMLFormElement): Wrong =>
	wrongOf([
		...['first_name', 'last_name', 'sales_id'].map((name) => [name, field(form, name) ? '' : 'Required'] as const),
		...rowChecks(form, 'email_jsonb', 'email', emailError),
		['linkedin_url', linkedinError(field(form, 'linkedin_url'))],
	]);

/** The checks a contact form makes as it is sent, shown by its inputs (event `contactcheck` on `[data-contact-inputs=formId]`);
 * the record when nothing is wrong. */
export function checkContact(form: HTMLFormElement, formId: string): Row | null {
	const wrong = contactErrors(form);
	document.querySelector(`[data-contact-inputs="${formId}"]`)?.dispatchEvent(new CustomEvent('contactcheck', { detail: wrong }));
	return Object.keys(wrong).length ? null : contactFromForm(form);
}

/** ContactInputs.tsx: an address typed or pasted while there is no name gives both; the names it gave. */
export function nameFrom(field: HTMLInputElement, email: string): [first: string, last: string] | null {
	if (!field.name?.startsWith('email_jsonb.') || !email) return null;
	const [one, two] = ['first_name', 'last_name'].map((name) => field.form!.elements.namedItem(name) as HTMLInputElement) as [HTMLInputElement, HTMLInputElement];
	if (one.value || two.value) return null;
	const [first, last] = email.split('@')[0]!.split('.');
	const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
	one.value = capital(first!);
	two.value = last ? capital(last) : '';
	return [one.value, two.value];
}
