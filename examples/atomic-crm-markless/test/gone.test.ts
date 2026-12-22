// Records whose deletion waits for its Undo are left out of what that browser reads (server/gone.ts).
import { expect, test } from 'vite-plus/test';
import { withoutGone } from '../server/gone.ts';

const page = { rows: [{ id: 3 }, { id: 4 }, { id: 5 }], total: 500 };
const left = (resource: string, cookies: string | null) => {
	const { rows, total } = withoutGone(resource, page, cookies);
	return [rows.map((r) => r.id).join(), total];
};

test('the records the cookie names are left out, of their own table and its summary view only, and of the total', () => {
	const cookies = 'atomic_mobile=0; atomic_gone=contacts.4.5.99~tags.3; atomic_session=x';
	expect(left('contacts', cookies)).toEqual(['3', 498]);
	expect(left('contacts_summary', cookies)).toEqual(['3', 498]);
	expect(left('tags', cookies)).toEqual(['4,5', 499]);
	expect(left('companies', cookies)).toEqual(['3,4,5', 500]);
});

test('a cookie of another shape is ignored whole', () => {
	for (const value of ['contacts.4)', 'contacts.4.x', 'contacts.', 'contacts', 'contacts.4,5', 'contacts.4~tags', "contacts.4'"]) expect(left('contacts', `atomic_gone=${value}`)).toEqual(['3,4,5', 500]);
	expect(left('contacts', null)).toEqual(['3,4,5', 500]);
});
