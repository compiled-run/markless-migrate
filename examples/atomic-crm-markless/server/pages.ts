// What each page and its parts show, read straight from the database as the visitor whose request is answered. The
// components call these as they are; after a save Markless calls them again, all of a page's in one request.
import { activityPage } from '../lib/activity.ts';
import { dashboardAhead, companyAhead, contactAhead, hotContacts as hot } from '../lib/ahead.ts';
import { companiesPage } from '../lib/companies.ts';
import { companyPage } from '../lib/company-show.ts';
import { configuration } from '../lib/configuration.ts';
import { contactPage } from '../lib/contact-show.ts';
import { CONTACT_DEFAULTS, contactsPage } from '../lib/contacts.ts';
import { getList, getOne, type Row } from '../lib/data.ts';
import { dealEditView, dealsBoard, dealsChart, dealView } from '../lib/deals.ts';
import { boardSearch } from '../lib/list-memory.ts';
import { pageInfo, paramsSearch, readParams } from '../lib/list-params.ts';
import { notePage } from '../lib/note-page.ts';
import { activeSales } from '../lib/sales.ts';
import { settingsView } from '../lib/settings-view.ts';
import { loadTasks } from '../lib/tasks-read.ts';
import { cookies, identity, mobile } from './client.ts';

export const brand = () => configuration();
export const me = async () => (await identity())!;
/** A page that is only its frame: the phone's has a drawer that offers the account managers. */
export async function frame() {
	const phone = mobile();
	const [sale, sales] = await Promise.all([me(), phone ? activeSales() : []]);
	return { me: sale, mobile: phone, sales };
}

// ---------- dashboard ----------

export async function dashboard() {
	const sale = await me();
	void dashboardAhead(sale.id, mobile());
	const one = { pagination: { page: 1, perPage: 1 } };
	const [sales, cfg, contacts, notes, deals] = await Promise.all([activeSales(), configuration(), getList('contacts', one), getList('contact_notes', one), getList('deals', one)]);
	const first = contacts.data[0];
	return { me: sale, mobile: mobile(), sales, taskTypes: cfg.taskTypes, contacts: contacts.total, firstContact: first?.id ?? null, firstName: first ? `${first.first_name} ${first.last_name}` : '', notes: notes.total, deals: deals.total };
}
export const hotContacts = (saleId: number) => hot(saleId);
export const chart = () => dealsChart();
export const latest = (meId: number, count: number, companyId?: number, phone?: boolean) => activityPage(meId, count, companyId, phone);
export async function tasks(saleId: number | null, contactId: number | null) {
	const [cfg, list] = await Promise.all([configuration(), loadTasks(saleId, contactId)]);
	return { phone: mobile(), ofContact: contactId !== null, taskTypes: cfg.taskTypes, tasks: list.map((t): Row => ({ ...t, typeLabel: cfg.taskTypes.find((x) => x.value === t.type)?.label ?? t.type })) };
}

// ---------- contacts ----------

export async function contacts(search: string) {
	const phone = mobile();
	const sale = await me();
	// The mobile list has no name search (ContactListLayoutMobile drops a `q` set elsewhere).
	const [list, sales] = await Promise.all([contactsPage(phone ? withoutSearch(search) : search, sale.id), phone ? activeSales() : []]);
	return { me: sale, mobile: phone, sales, list };
}
function withoutSearch(search: string): string {
	const p = readParams(search, CONTACT_DEFAULTS);
	const { q: _q, ...filter } = p.filter;
	return paramsSearch({ ...p, filter });
}
export async function contact(id: number) {
	const sale = await me();
	void contactAhead(id);
	const phone = mobile();
	// The phone's tasks stand behind a tab, the desktop's beside the page (components/task-list.tsui).
	const [view, sales, open] = await Promise.all([contactPage(id, sale.id), phone ? activeSales() : [], phone ? tasks(null, id) : { phone, ofContact: true, taskTypes: [], tasks: [] }]);
	return { me: sale, mobile: phone, sales, view, tasks: open };
}
export async function contactForm(id: number) {
	const [sale, record, sales] = await Promise.all([me(), getOne('contacts', id), activeSales()]);
	const [company, view] = await Promise.all([record.company_id != null ? getOne('companies', record.company_id).catch(() => null) : null, contactPage(id, sale.id)]);
	return { me: sale, sales, contact: record, companyName: (company?.name as string | undefined) ?? '', view };
}
export async function newContact() {
	const [sale, sales] = await Promise.all([me(), activeSales()]);
	return { me: sale, sales };
}
export async function note(contactId: number, noteId: number) {
	const sale = await me();
	if (!mobile()) return { me: sale, mobile: false, sales: [], contactId, note: null, edit: { id: 0, text: '', title: '' } };
	const [found, sales] = await Promise.all([notePage(contactId, noteId, sale.id), activeSales()]);
	return { me: sale, mobile: true, sales, contactId, note: found, edit: { id: found.id, text: found.text, title: found.editTitle } };
}

// ---------- companies ----------

export async function companies(search: string) {
	const sale = await me();
	return { me: sale, list: await companiesPage(search, sale.id) };
}
export async function newCompany() {
	const [sale, sales, cfg] = await Promise.all([me(), activeSales('newest'), configuration()]);
	return { me: sale, sales, sectors: cfg.companySectors, company: { sales_id: sale.id } };
}
export async function companyForm(id: number) {
	const sale = await me();
	const [company, sales, view, cfg] = await Promise.all([getOne('companies', id), activeSales('newest'), companyPage(id, sale.id, 'none', { field: 'last_name', order: 'ASC' }), configuration()]);
	return { me: sale, company, sales, view, sectors: cfg.companySectors };
}
/** The page's frame, and on a phone all of it; the desktop's tabs read `companyTab`. */
export async function company(id: number) {
	const sale = await me();
	if (!mobile()) {
		await companyAhead(id, sale.id);
		return { me: sale, mobile: false, sales: [], view: null };
	}
	const [sales, view] = await Promise.all([activeSales(), companyPage(id, sale.id, 'contacts', { field: 'last_name', order: 'ASC' })]);
	return { me: sale, mobile: true, sales, view };
}
export const companyTab = (id: number, meId: number, tab: string, sort: { field: string; order: 'ASC' | 'DESC' }) => companyPage(id, meId, tab, sort);

// ---------- deals ----------

export async function board(path: string, search: string) {
	// Under a deal's dialog, whose address says nothing of the board, it stays as it was left.
	const address = path !== '/deals' && !new URLSearchParams(search).has('filter') ? boardSearch(cookies()) : search;
	const [found, sales, sale] = await Promise.all([dealsBoard(address), activeSales(), me()]);
	const { filter } = found.params;
	const manager = sales.find((s) => s.value === String(filter.sales_id ?? ''));
	return { board: found, sales, managerLabel: manager?.label ?? '', managerValue: manager?.value ?? '', admin: Boolean(sale.administrator), meId: sale.id, mine: filter.sales_id !== undefined, companyId: filter.company_id === undefined ? null : Number(filter.company_id), q: String(filter.q ?? '') };
}
export async function deal(id: number) {
	const sale = await me();
	return { me: sale, view: await dealView(id, sale.id) };
}
export const dealForm = async (id: number) => ({ view: await dealEditView(id) });
export async function newDeal() {
	const [sale, sales, cfg] = await Promise.all([me(), activeSales(), configuration()]);
	return { me: sale, sales, stages: cfg.dealStages, categories: cfg.dealCategories };
}
/** All of them at once; each dialog finds its own with the request (server/client.ts). One that is gone is left out. */
export async function dealsAhead(ids: string) {
	const sale = await me();
	const asked = ids.split(',').map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, 12);
	const there = await Promise.all(asked.map((id) => dealView(id, sale.id).then(() => id, () => 0)));
	return { ids: there.filter(Boolean).map((id) => ({ id: String(id) })) };
}

// ---------- users and settings ----------

export async function users(search: string, defaults: Parameters<typeof readParams>[1]) {
	const params = readParams(search, defaults);
	const [sale, list] = await Promise.all([me(), getList('sales', { filter: params.filter, sort: { field: params.sort, order: params.order }, pagination: { page: params.page, perPage: params.perPage } })]);
	return { me: sale, params, rows: list.data, info: pageInfo(params, list.total), q: String(params.filter.q ?? '') };
}
export async function user(id: number) {
	const [mine, sale] = await Promise.all([me(), getOne('sales', id)]);
	return { me: mine, sale, title: `Edit ${sale.first_name} ${sale.last_name}`, self: sale.id === mine.id };
}
export async function profile() {
	const mine = await me();
	const sale = await getOne('sales', mine.id);
	const emails = ((sale.secondary_emails ?? []) as string[]).filter(Boolean);
	return { me: mine, sale, emails, secondary: emails.length ? emails.join(', ') : 'None' };
}
export async function settings() {
	const [page, view] = await Promise.all([frame(), settingsView()]);
	const secondary = ((page.me.secondary_emails ?? []) as string[]).map((value, i) => ({ name: `secondary_emails.${i}`, label: `Secondary email ${i + 1}`, value }));
	return { ...page, view, secondary };
}
