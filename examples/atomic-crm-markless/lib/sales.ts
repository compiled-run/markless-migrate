// The account managers a form offers: the active sales, by last name for a contact (ContactInputs.tsx), and newest first
// for a company, whose field asks for no order (CompanyInputs.tsx; ra-core's default).
import { getList } from './data.ts';

export async function activeSales(order: 'last_name' | 'newest' = 'last_name'): Promise<{ value: string; label: string }[]> {
	const sales = await getList('sales', { filter: { 'disabled@neq': true }, sort: order === 'newest' ? { field: 'id', order: 'DESC' } : { field: 'last_name', order: 'ASC' }, pagination: { page: 1, perPage: 25 } });
	return sales.data.map((s) => ({ value: String(s.id), label: `${s.first_name} ${s.last_name}` }));
}
