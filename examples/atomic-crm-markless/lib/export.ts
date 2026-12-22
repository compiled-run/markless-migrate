// The lists' Export (admin/export-button.tsx, bulk-export-button.tsx): the records of the list's filter and sort, up
// to 1000 whatever the page, as CSV (lib/csv.ts); contacts with the columns
// of acrm/contacts/ContactList.tsx's exporter.
import { toCsv } from './csv.ts';
import { getList, getMany, type Row } from './data.ts';
import type { ListParams } from './list-params.ts';
import { notify } from './notify.ts';

const MAX_RESULTS = 1000;

/** ra-core's downloadCSV. */
function downloadCSV(csv: string, filename: string): void {
	const link = document.createElement('a');
	link.style.display = 'none';
	link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
	link.download = `${filename}.csv`;
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/** Records by id, for the ids `field` holds in `records` (ra-core's fetchRelatedRecords). */
async function related(records: Row[], field: string, resource: string): Promise<Map<number, Row>> {
	const ids = [...new Set(records.flatMap((r) => r[field] ?? []))] as number[];
	return new Map((await getMany(resource, ids)).map((r: Row) => [r.id, r]));
}

/** The row with `moved` right after `key`: where the original's table has the column (the port joins it on at the end). */
function placed(row: Row, moved: string, key: string): Row {
	if (!(moved in row)) return row;
	const { [moved]: value, ...rest } = row;
	return Object.fromEntries(Object.entries(rest).flatMap((entry) => (entry[0] === key ? [entry, [moved, value]] : [entry])));
}

async function contactRows(records: Row[]): Promise<Row[]> {
	const [companies, sales, tags] = await Promise.all([related(records, 'company_id', 'companies'), related(records, 'sales_id', 'sales'), related(records, 'tags', 'tags')]);
	const of = (list: Row[] | null, type: string, key: string) => list?.find((x) => x.type === type)?.[key];
	return records.map((contact) => {
		const sale = contact.sales_id != null ? sales.get(contact.sales_id) : undefined;
		const row: Row = {
			...contact,
			company: contact.company_id != null ? companies.get(contact.company_id)?.name : undefined,
			sales: sale ? `${sale.first_name} ${sale.last_name}` : undefined,
			tags: ((contact.tags ?? []) as number[]).map((id) => tags.get(id)?.name).join(', '),
			email_work: of(contact.email_jsonb, 'Work', 'email'),
			email_home: of(contact.email_jsonb, 'Home', 'email'),
			email_other: of(contact.email_jsonb, 'Other', 'email'),
			email_jsonb: JSON.stringify(contact.email_jsonb),
			phone_work: of(contact.phone_jsonb, 'Work', 'number'),
			phone_home: of(contact.phone_jsonb, 'Home', 'number'),
			phone_other: of(contact.phone_jsonb, 'Other', 'number'),
			phone_jsonb: JSON.stringify(contact.phone_jsonb),
		};
		delete row.email_fts;
		delete row.phone_fts;
		return placed(row, 'tags', 'status');
	});
}

export async function exportRecords(resource: string, records: Row[]): Promise<void> {
	const rows = resource === 'contacts' ? await contactRows(records) : resource === 'deals' ? records.map((deal) => placed(deal, 'contact_ids', 'company_id')) : records;
	downloadCSV(toCsv(rows), resource);
}

/** Ticked contacts are read from their table, without what the list's view adds to it (ra-core's getMany). */
export const exportTicked = async (ids: number[]): Promise<void> =>
	exportRecords(
		'contacts',
		(await getMany('contacts', ids)).map(({ company_name: _company, nb_tasks: _tasks, ...contact }: Row) => contact),
	);

/** Exports the list the address describes; `permanent` is a filter the list always has. */
export async function exportList(resource: string, params: ListParams, permanent: Record<string, unknown> = {}): Promise<void> {
	try {
		const found = await getList(resource, { filter: { ...params.filter, ...permanent }, sort: { field: params.sort, order: params.order }, pagination: { page: 1, perPage: MAX_RESULTS } });
		await exportRecords(resource, found.data);
	} catch (error) {
		console.error(error);
		notify('HTTP Error', { type: 'error' });
	}
}
