// What a submitted company form (components/companies/company-inputs.tsui) describes, and its checks
// (acrm/companies/CompanyInputs.tsx: name required, website and context links URLs, LinkedIn URL from linkedin.com;
// CompanyCreate.tsx and CompanyEdit.tsx put https:// before a website without a scheme).
import type { Row } from './data.ts';
import { field, linkedinError, rowChecks, rowsOf, urlError, wrongOf, type Wrong } from './forms.ts';

/** What is wrong in the form, by field name. */
export const companyErrors = (form: HTMLFormElement): Wrong =>
	wrongOf([
		['name', field(form, 'name') ? '' : 'Required'],
		['website', urlError(field(form, 'website'))],
		['linkedin_url', linkedinError(field(form, 'linkedin_url'))],
		...rowChecks(form, 'context_links', '', urlError),
	]);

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
