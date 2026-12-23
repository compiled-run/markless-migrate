// What a submitted company form (components/companies/company-inputs.tsrx) describes, and its checks
// (acrm/companies/CompanyInputs.tsx: name required, website and context links URLs, LinkedIn URL from linkedin.com;
// CompanyCreate.tsx and CompanyEdit.tsx put https:// before a website without a scheme).
import type { Row } from './data.ts';
import { field, rowsOf } from './forms.ts';

const URL_PATTERN = /^(http:\/\/www\.|https:\/\/www\.|http:\/\/|https:\/\/)?[a-z0-9]+([-.]{1}[a-z0-9]+)*\.[a-z]{2,63}(:[0-9]{1,5})?(\/.*)?$/i;
const isUrl = (url: string) => !url || URL_PATTERN.test(url);
const LINKEDIN = /^http(?:s)?:\/\/(?:www\.)?linkedin.com\//;
/** misc/isLinkedInUrl.ts: '' when fine, else the message. */
const linkedinError = (url: string): string => {
	if (!url) return '';
	try {
		return LINKEDIN.test(new URL(url).href) ? '' : 'URL must be from linkedin.com';
	} catch {
		return 'Must be a valid URL';
	}
};

/** The errors to show, by field name ('' when none). */
export function companyErrors(form: HTMLFormElement): Record<string, string> {
	const errors: Record<string, string> = {};
	if (!field(form, 'name').trim()) errors.name = 'Required';
	if (!isUrl(field(form, 'website'))) errors.website = 'Must be a valid URL';
	const linkedin = linkedinError(field(form, 'linkedin_url'));
	if (linkedin) errors.linkedin_url = linkedin;
	return errors;
}

export function companyFromForm(form: HTMLFormElement): Row {
	const text = (name: string) => field(form, name) || null;
	let website = field(form, 'website');
	if (website && !website.startsWith('http')) website = `https://${website}`;
	const size = field(form, 'size');
	const sales = field(form, 'sales_id');
	return {
		name: field(form, 'name'),
		website: website || null,
		linkedin_url: text('linkedin_url'),
		phone_number: text('phone_number'),
		sector: text('sector'),
		size: size ? Number(size) : null,
		revenue: text('revenue'),
		tax_identifier: text('tax_identifier'),
		address: text('address'),
		city: text('city'),
		zipcode: text('zipcode'),
		state_abbr: text('state_abbr'),
		country: text('country'),
		description: text('description'),
		context_links: rowsOf(form, 'context_links').map((row) => row.text!).filter(Boolean),
		sales_id: sales ? Number(sales) : null,
	};
}
