// The signed-in user's own names, address and other addresses, saved one at a time from the phone's settings
// (acrm/settings/SettingsPageMobile.tsx: ProfileSection, SecondaryEmailRows), and what is said when the server refuses
// a user's change (acrm/sales/salesErrorNotification.ts).
import { getOne, identity, salesUpdate, type HttpError } from './data.ts';
import { roleOf } from './my-picture.ts';
import { notify } from './notify.ts';
import { refresh } from './refresh.ts';

const MESSAGE_BY_CODE: Record<string, string> = {
	email_taken: 'crm.profile.email_taken',
	secondary_email_taken: 'crm.profile.secondary_email_taken',
	secondary_email_is_primary: 'crm.profile.secondary_email_is_primary',
	invalid_secondary_email: 'crm.profile.secondary_email_invalid',
	too_many_secondary_emails: 'crm.profile.too_many_secondary_emails',
};
export function notifySalesError(error: unknown, fallback = 'crm.profile.update_error'): void {
	const { code, email } = ((error as HttpError).body ?? {}) as { code?: string; email?: string };
	notify((code && MESSAGE_BY_CODE[code]) || fallback, { type: 'error', messageArgs: { email: email ?? '' } });
}

// ra-core's email()
const EMAIL = /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

/** Marks each address in the list that is none, and answers whether all are; `marked`: only those marked already, as the
 * form library looks again at a field once it was found wrong. Written to the rows themselves: an expression in a list's row
 * keeps what it was when drawn. */
export function markEmails(form: HTMLFormElement, marked = false): boolean {
	let first: HTMLInputElement | undefined;
	for (const field of form.querySelectorAll<HTMLInputElement>('li:not([hidden]) input[name^="secondary_emails."]')) {
		if (marked && field.getAttribute('aria-invalid') !== 'true') continue;
		const wrong = Boolean(field.value.trim()) && !EMAIL.test(field.value.trim());
		field.setAttribute('aria-invalid', String(wrong));
		field.nextElementSibling?.toggleAttribute('hidden', !wrong);
		if (wrong) first ??= field;
	}
	return !first;
}

/** `rowsave` of a settings row: `first_name`, `last_name`, `email`, or `secondary_emails.<n>` (one past the last adds). */
export async function saveMyField(event: Event): Promise<void> {
	const { name, value } = (event as CustomEvent<{ name: string; value: string }>).detail;
	const me = (await identity())!;
	const sale = await getOne('sales', me.id);
	const { first_name, last_name, email } = sale;
	const change: Record<string, unknown> = { ...roleOf(sale), first_name, last_name, email };
	const [, index] = name.split('.');
	if (index === undefined) change[name] = value;
	else {
		if (value && !EMAIL.test(value)) return notify('crm.profile.secondary_email_invalid', { type: 'error', messageArgs: { email: value } });
		const emails: string[] = [...(sale.secondary_emails ?? [])];
		if (value) emails[Number(index)] = value;
		else emails.splice(Number(index), 1);
		change.secondary_emails = emails;
	}
	try {
		await salesUpdate(me.id, change);
	} catch (error) {
		notifySalesError(error);
	}
	await refresh();
}
