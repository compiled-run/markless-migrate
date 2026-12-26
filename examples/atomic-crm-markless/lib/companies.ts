// What the companies list (acrm/companies/CompanyList.tsx, CompanyListFilter.tsx, GridList.tsx, CompanyCard.tsx)
// shows for its parameters, read on the server for each address (lib/list-params.ts).
import { SIZES } from './config.ts';
import { configuration } from './configuration.ts';
import { getList, type Row } from './data.ts';
import { isSelected, pageInfo, readParams } from './list-params.ts';
import type { FilterButton } from './contacts.ts';

export const COMPANY_DEFAULTS = { sort: 'name', order: 'ASC' as const, perPage: 25 };
const MAX_AVATARS = 3;
const SORT_LABELS: Record<string, string> = { name: 'company name', created_at: 'created at', nb_contacts: 'number of contacts' };

export interface CompanyCardView {
	readonly id: number;
	readonly name: string;
	readonly sector: string;
	readonly logo: string | null;
	readonly initial: string;
	readonly contacts: { id: number; first: string; last: string; avatar: string | null; title: string }[];
	readonly more: string;
	readonly hasDeals: boolean;
	readonly deals: string;
	readonly dealsLabel: string;
}

export async function companiesPage(search: string, meId: number) {
	const params = readParams(search, COMPANY_DEFAULTS);
	const [cfg, page, sales] = await Promise.all([
		configuration(),
		getList('companies', { filter: params.filter, sort: { field: params.sort, order: params.order }, pagination: { page: params.page, perPage: params.perPage } }),
		getList('sales', { pagination: { page: 1, perPage: 100 }, sort: { field: 'last_name', order: 'ASC' }, filter: { 'disabled@neq': true } }),
	]);
	const ids = page.data.map((c) => c.id);
	// ReferenceManyField contacts by company_id for each card (25 a company, ra-core's default order id DESC)
	const contacts = ids.length ? await getList('contacts', { filter: { 'company_id@in': `(${ids.join(',')})` }, sort: { field: 'id', order: 'DESC' }, pagination: { page: 1, perPage: 10000 }, select: ['id', 'company_id', 'first_name', 'last_name', 'avatar'] }) : { data: [] as Row[], total: 0 };
	const byCompany = new Map<number, Row[]>();
	for (const c of contacts.data) byCompany.set(c.company_id, [...(byCompany.get(c.company_id) ?? []), c]);
	const cards: CompanyCardView[] = page.data.map((c: Row) => {
		const list = byCompany.get(c.id) ?? [];
		const shown = c.nb_contacts ? list.slice(0, MAX_AVATARS) : [];
		return {
			id: c.id,
			name: c.name ?? '',
			sector: cfg.companySectors.find((s) => s.value === c.sector)?.label ?? '',
			logo: (c.logo?.src as string | undefined) ?? null,
			initial: String(c.name ?? '').charAt(0),
			contacts: shown.map((p) => ({ id: p.id, first: String(p.first_name ?? '').charAt(0).toUpperCase(), last: String(p.last_name ?? '').charAt(0).toUpperCase(), avatar: (p.avatar?.src as string | undefined) ?? null, title: `${p.first_name} ${p.last_name}` })),
			more: c.nb_contacts && list.length > MAX_AVATARS ? `+${list.length - MAX_AVATARS}` : '',
			hasDeals: Boolean(c.nb_deals),
			deals: String(c.nb_deals ?? 0),
			dealsLabel: c.nb_deals === 1 ? 'Deal' : 'Deals',
		};
	});
	const f = params.filter;
	const sizeButtons: FilterButton[] = SIZES.map((s) => ({ key: String(s.value), label: s.label, value: { size: s.value }, active: isSelected({ size: s.value }, f) }));
	const sectorButtons: FilterButton[] = cfg.companySectors.map((s) => ({ key: s.value, label: s.label, value: { sector: s.value }, active: isSelected({ sector: s.value }, f) }));
	const managerButtons: FilterButton[] = [
		{ key: 'me', label: 'Me', value: { sales_id: meId }, active: isSelected({ sales_id: meId }, f) },
		...sales.data.filter((s) => s.id !== meId).slice(0, 10).map((s) => ({ key: String(s.id), label: `${s.first_name} ${s.last_name}`, value: { sales_id: s.id }, active: isSelected({ sales_id: s.id }, f) })),
	];
	return {
		params,
		cards,
		total: page.total,
		empty: !page.data.length && !Object.keys(f).length,
		info: pageInfo(params, page.total),
		sizes: sizeButtons,
		sectors: sectorButtons,
		managers: managerButtons,
		sortLabel: `Sort by ${SORT_LABELS[params.sort] ?? params.sort} ${params.order === 'ASC' ? 'ascending' : 'descending'}`,
		q: String(f.q ?? ''),
	};
}
