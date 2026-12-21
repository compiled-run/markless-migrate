// The merge dialog's suggested target (ContactMergeButton.tsx): the first other contact with the same first and last
// name, sent to the dialog as `suggest` once it is open. The current contact is read from the element's data.
import { getList } from './data.ts';
import { contactPosition } from './deals.ts';

export const suggestTarget = (el: HTMLElement) => {
	const { loserId, firstName, lastName } = el.dataset;
	void getList('contacts', { filter: { first_name: firstName, last_name: lastName, 'id@neq': `${loserId}` }, pagination: { page: 1, perPage: 10 } }).then((found) => {
		const c = found.data[0];
		if (!c) return;
		el.dispatchEvent(new CustomEvent('suggest', { detail: { id: c.id, name: `${c.first_name ?? ''} ${c.last_name ?? ''}`, first: String(c.first_name ?? '').charAt(0).toUpperCase(), last: String(c.last_name ?? '').charAt(0).toUpperCase(), avatar: c.avatar?.src ?? null, position: contactPosition(c) } }));
	});
	return {};
};
