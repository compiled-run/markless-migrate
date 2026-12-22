// The tasks of a user or of a contact, each with its contact's name.
import { getList, getMany, type Row } from './data.ts';

export async function loadTasks(saleId: number | null, contactId: number | null): Promise<Row[]> {
	const tasks = (await getList('tasks', { pagination: { page: 1, perPage: 1000 }, sort: { field: 'due_date', order: 'ASC' }, filter: contactId !== null ? { contact_id: contactId } : { sales_id: saleId } })).data;
	const contacts = await getMany('contacts', [...new Set(tasks.map((t) => t.contact_id))]);
	const names = new Map(contacts.map((c) => [c.id, `${c.first_name} ${c.last_name}`]));
	return tasks.map((t) => ({ ...t, contact_name: names.get(t.contact_id) ?? '' }));
}
