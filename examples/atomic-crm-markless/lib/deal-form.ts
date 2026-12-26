// What a submitted deal form (components/deals/deal-inputs.tsui) describes, and the required fields it misses.
import type { Row } from './data.ts';
import { field } from './forms.ts';

const ids = (value: string) => (value ? value.split(',').map(Number) : []);

export function dealMissing(form: HTMLFormElement): string[] {
	return ['name', 'company_id', 'amount', 'stage'].filter((name) => !field(form, name).trim());
}

export function dealFromForm(form: HTMLFormElement): Row {
	return {
		name: field(form, 'name'),
		description: field(form, 'description') || null,
		company_id: Number(field(form, 'company_id')),
		contact_ids: ids(field(form, 'contact_ids')),
		categories: field(form, 'categories') ? field(form, 'categories').split(',') : [],
		amount: Number(field(form, 'amount')),
		expected_closing_date: field(form, 'expected_closing_date') || null,
		stage: field(form, 'stage'),
	};
}
