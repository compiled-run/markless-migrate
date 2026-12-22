// Records whose deletion waits for its Undo are left out of what that browser reads (server/gone.ts).
import { expect, test } from 'vite-plus/test';
import { withoutGone } from '../server/gone.ts';

const ids = (resource: string, cookies: string | null, search = '') => withoutGone(resource, search, cookies).getAll('id');

test('the records the cookie names are left out, of their own table and its summary view only', () => {
	const cookies = 'atomic_mobile=0; atomic_gone=contacts.4.5~tags.2; atomic_session=x';
	expect(ids('contacts', cookies)).toEqual(['not.in.(4,5)']);
	expect(ids('contacts_summary', cookies)).toEqual(['not.in.(4,5)']);
	expect(ids('tags', cookies)).toEqual(['not.in.(2)']);
	expect(ids('companies', cookies)).toEqual([]);
});

test('the filter asked for stays', () => {
	expect(ids('contacts', 'atomic_gone=contacts.4', 'id=in.(4,6)&limit=10')).toEqual(['in.(4,6)', 'not.in.(4)']);
});

test('a cookie of another shape is ignored whole: nothing of it reaches the query', () => {
	for (const value of ['contacts.4)%20or%20(1', 'contacts.4.x', 'contacts.', 'contacts', 'contacts.4,5', 'contacts.4~tags', "contacts.4'"]) expect(ids('contacts', `atomic_gone=${value}`)).toEqual([]);
	expect(ids('contacts', null)).toEqual([]);
});
