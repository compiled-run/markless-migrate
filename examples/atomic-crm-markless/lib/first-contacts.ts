// The contacts a picker offers before a word is typed. The original reads them as the dialog that holds the picker opens;
// so does the port (`readAhead`), and the picker, opened, has them at once.
import { getList, type ListResult } from './data.ts';

let ahead: Promise<ListResult> | undefined;
const read = () => getList('contacts_summary', { sort: { field: 'id', order: 'DESC' }, pagination: { page: 1, perPage: 25 } });

export function readAhead(): void {
	ahead = read();
	// Said by the picker, when it asks again.
	ahead.catch(() => {});
}

export async function firstContacts(): Promise<ListResult> {
	const found = await ahead?.catch(() => undefined);
	ahead = undefined;
	return found ?? read();
}
