// What a company's page (acrm/companies/CompanyShow.tsx, CompanyAside.tsx) shows, read on the server: the tab counts,
// the contacts (contacts_summary by company, by last name until one sorts them) and deals (by name) tabs, and the aside.
import { SIZES } from './config.ts';
import { configuration } from './configuration.ts';
import { getList, getOne, type Row } from './data.ts';
import { formatRelativeDate } from './dates.ts';
import { wall } from './zone.ts';
import { categoryLabels } from './deals.ts';
import { hexToRgb, tagStyle } from './contacts.ts';
import { getMany } from './data.ts';
import { t } from './i18n.ts';

const longDate = (v: string) => new Intl.DateTimeFormat('en', { year: 'numeric', month: 'long', day: 'numeric' }).format(wall(v));
const baseUrl = (url: string) => new URL(url.startsWith('http') ? url : `https://${url}`).hostname;
const money = (n: number, currency: string) => n.toLocaleString('en-US', { notation: 'compact', style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumSignificantDigits: 3 });

export type ContactSort = { field: string; order: 'ASC' | 'DESC' };
export const CONTACT_SORTS = ['last_name', 'first_name', 'last_seen'];
const BY_LAST_NAME: ContactSort = { field: 'last_name', order: 'ASC' };

/** A company's contacts as its tab shows them. */
export async function companyContacts(id: number, sort: ContactSort) {
	const [cfg, contacts] = await Promise.all([configuration(), getList('contacts_summary', { filter: { company_id: id }, sort, pagination: { page: 1, perPage: 25 } })]);
	const tags = await getMany('tags', [...new Set(contacts.data.flatMap((c) => c.tags ?? []))]);
	const tagById = new Map(tags.map((tag) => [tag.id, tag]));
	return contacts.data.map((c) => {
		const status = cfg.noteStatuses.find((s) => s.value === c.status);
		return {
			id: c.id as number,
			name: `${c.first_name} ${c.last_name}`,
			first: String(c.first_name ?? '').charAt(0).toUpperCase(),
			last: String(c.last_name ?? '').charAt(0).toUpperCase(),
			avatar: (c.avatar?.src as string | undefined) ?? null,
			title: c.title ?? '',
			subtitle: `${c.title ?? ''}${c.nb_tasks ? ` - ${t('crm.common.task_count', { smart_count: c.nb_tasks })}` : ''}`,
			tags: [...(c.tags ?? [])].sort((a: number, b: number) => a - b).flatMap((tid: number) => {
				const tag = tagById.get(tid);
				return tag ? [{ id: tid, name: tag.name as string, style: `${tagStyle(tag.color)} border: 0px;` }] : [];
			}),
			hasLastSeen: Boolean(c.last_seen),
			lastActivity: c.last_seen ? t('crm.common.last_activity_with_date', { date: formatRelativeDate(c.last_seen) }) : '',
			hasStatus: Boolean(status),
			statusLabel: status?.label ?? '',
			statusStyle: status ? `background-color: ${hexToRgb(status.color)};` : '',
		};
	});
}
export type CompanyContact = Awaited<ReturnType<typeof companyContacts>>[number];

export async function companyPage(id: number, meId: number, tab: string, sort = BY_LAST_NAME) {
	const [cfg, company] = await Promise.all([configuration(), getOne('companies', id)]);
	const [contacts, deals, sale] = await Promise.all([
		tab === 'contacts' && company.nb_contacts ? companyContacts(id, sort) : Promise.resolve([] as CompanyContact[]),
		tab === 'deals' && company.nb_deals ? getList('deals', { filter: { company_id: id }, sort: { field: 'name', order: 'ASC' }, pagination: { page: 1, perPage: 25 } }) : Promise.resolve({ data: [] as Row[], total: 0 }),
		company.sales_id != null && company.sales_id !== meId ? getOne('sales', company.sales_id).catch(() => null) : Promise.resolve(null),
	]);
	const nbContacts = Number(company.nb_contacts ?? 0);
	const nbDeals = Number(company.nb_deals ?? 0);
	const website = company.website ? String(company.website) : '';
	return {
		id: company.id as number,
		name: company.name ?? '',
		logo: (company.logo?.src as string | undefined) ?? null,
		initial: String(company.name ?? '').charAt(0),
		contactsTab: nbContacts === 0 ? t('resources.companies.no_contacts') : t('resources.companies.nb_contacts', { smart_count: nbContacts }),
		hasContacts: nbContacts > 0,
		dealsTab: t('resources.companies.nb_deals', { smart_count: nbDeals }),
		hasDeals: nbDeals > 0,
		sort,
		contacts,
		deals: deals.data.map((d) => ({
			id: d.id as number,
			name: d.name ?? '',
			line: `${cfg.dealStages.find((s) => s.value === d.stage)?.label ?? ''}${d.amount != null ? `, ${money(Number(d.amount), cfg.currency)}` : ''}${(d.categories ?? []).length ? `, ${categoryLabels(d.categories, cfg.dealCategories)}` : ''}`,
			lastActivity: t('crm.common.last_activity_with_date', { date: formatRelativeDate(d.updated_at) }),
		})),
		// CompanyInfo
		hasInfo: Boolean(company.website || company.linkedin_url || company.phone_number),
		website,
		websiteHref: website,
		hasWebsite: Boolean(website),
		linkedin: company.linkedin_url ?? '',
		phone: company.phone_number ?? '',
		// AddressInfo
		hasAddress: Boolean(company.address || company.city || company.zipcode || company.state_abbr),
		address: company.address ?? '',
		city: company.city ?? '',
		zipcode: company.zipcode ?? '',
		stateAbbr: company.state_abbr ?? '',
		country: company.country ?? '',
		// ContextInfo
		sector: cfg.companySectors.find((s) => s.value === company.sector)?.label ?? '',
		size: SIZES.find((s) => s.value === company.size)?.label ?? '',
		hasSize: Boolean(company.size),
		revenue: company.revenue ?? '',
		taxIdentifier: company.tax_identifier ?? '',
		// AdditionalInfo
		description: company.description ?? '',
		links: ((company.context_links ?? []) as (string | null)[]).flatMap((link, key) => (link ? [{ key, href: link.startsWith('http') ? link : `https://${link}`, title: link, text: baseUrl(link) }] : [])),
		hasLinks: Boolean(company.context_links),
		followedBy: company.sales_id == null ? '' : company.sales_id === meId ? 'Followed by you' : `Followed by ${sale ? `${sale.first_name} ${sale.last_name}` : ''}`,
		addedOn: company.created_at ? `Added on ${longDate(company.created_at)} ` : '',
	};
}
