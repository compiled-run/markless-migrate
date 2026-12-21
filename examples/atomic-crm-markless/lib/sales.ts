// The account managers a form offers (ContactInputs' sales ReferenceInput): active sales by last name.
import { getList } from './data.ts';

export async function activeSales(): Promise<{ value: string; label: string }[]> {
	const sales = await getList('sales', { filter: { 'disabled@neq': true }, sort: { field: 'last_name', order: 'ASC' }, pagination: { page: 1, perPage: 25 } });
	return sales.data.map((s) => ({ value: String(s.id), label: `${s.first_name} ${s.last_name}` }));
}
