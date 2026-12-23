// acrm/activity/*: each activity_log row as what its line shows. The records the line names come from getMany of
// sales, contacts, deals and companies, as the original's ReferenceFields and useGetSalesName read them.
import { getList, getMany, type Row } from './data.ts';
import { formatRelativeDate } from './dates.ts';
import { t } from './i18n.ts';

export interface ActivityLine {
	readonly key: string;
	readonly kind: 'contactNote' | 'dealNote' | 'company' | 'contact' | 'deal';
	/** The line's opening words: `You added a note about`, `Anibal Corkery added deal`. */
	readonly lead: string;
	readonly date: string;
	readonly text: string;
	readonly contactId: number | null;
	readonly contactFirst: string;
	readonly contactLast: string;
	readonly contactAvatar: string | null;
	readonly dealId: number | null;
	readonly dealName: string;
	readonly companyId: number | null;
	readonly companyName: string;
	readonly companyLogo: string | null;
	readonly hasCompany: boolean;
	/** The mobile admin opens a contact's note on its own page and does not link deals. */
	readonly last: boolean;
	readonly phone: boolean;
	readonly noteHref: string;
}

const plain = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

export async function activityPage(meId: number, perPage: number, companyId?: number, phone = false) {
	const page = await getList('activity_log', { pagination: { page: 1, perPage }, sort: { field: 'date', order: 'DESC' }, filter: companyId ? { company_id: companyId } : {} });
	const rows = page.data;
	const saleIds = [...new Set(rows.map((r) => r.sales_id).filter((id) => id != null && id !== meId))];
	const contactIds = [...new Set(rows.flatMap((r) => (r.contact_note ? [r.contact_note.contact_id] : [])))];
	const dealIds = [...new Set(rows.flatMap((r) => (r.deal_note ? [r.deal_note.deal_id] : [])))];
	// A deal note's row names its deal's company, so no reading waits for another.
	const companyIds = [...new Set(rows.map((r) => r.company_id).filter((id) => id != null))];
	const [sales, contacts, deals, companies] = await Promise.all([getMany('sales', saleIds), getMany('contacts', contactIds), getMany('deals', dealIds), getMany('companies', companyIds)]);
	const by = (list: Row[]) => new Map(list.map((r) => [r.id, r]));
	const saleById = by(sales);
	const contactById = by(contacts);
	const dealById = by(deals);
	const companyById = by(companies);
	const lines: ActivityLine[] = [];
	for (const r of rows) {
		const sale = saleById.get(r.sales_id);
		const mine = r.sales_id === meId;
		const name = sale ? `${sale.first_name} ${sale.last_name}` : '';
		const KEY: Record<string, string> = { 'contactNote.created': 'note', 'dealNote.created': 'note_about_deal', 'company.created': 'company', 'contact.created': 'contact', 'deal.created': 'deal' };
		const lead = t(`crm.activity.${mine ? 'you_added' : 'added'}_${KEY[r.type]}`, { name });
		const base = { key: r.id as string, lead, date: formatRelativeDate(r.date), contactId: null, contactFirst: '', contactLast: '', contactAvatar: null, dealId: null, dealName: '', companyId: r.company_id ?? null, companyName: companyById.get(r.company_id)?.name ?? '', companyLogo: companyById.get(r.company_id)?.logo?.src ?? null, hasCompany: r.company_id != null, text: '', last: false, phone, noteHref: '' };
		if (r.type === 'contactNote.created' && r.contact_note) {
			const c = contactById.get(r.contact_note.contact_id);
			if (!plain(r.contact_note.text)) continue;
			lines.push({ ...base, kind: 'contactNote', text: plain(r.contact_note.text), noteHref: phone ? `/contacts/${r.contact_note.contact_id}/notes/${r.contact_note.id}` : `/contacts/${r.contact_note.contact_id}/show`, contactId: r.contact_note.contact_id, contactFirst: c?.first_name ?? '', contactLast: c?.last_name ?? '', contactAvatar: c?.avatar?.src ?? null });
		} else if (r.type === 'dealNote.created' && r.deal_note) {
			const d = dealById.get(r.deal_note.deal_id);
			const company = d ? companyById.get(d.company_id) : undefined;
			if (!plain(r.deal_note.text)) continue;
			lines.push({ ...base, kind: 'dealNote', text: plain(r.deal_note.text), dealId: r.deal_note.deal_id, dealName: d?.name ?? '', companyId: d?.company_id ?? null, companyName: company?.name ?? '', companyLogo: company?.logo?.src ?? null });
		} else if (r.type === 'company.created' && r.company) {
			lines.push({ ...base, kind: 'company', companyId: r.company.id, companyName: r.company.name, companyLogo: r.company.logo?.src ?? null });
		} else if (r.type === 'contact.created' && r.contact) {
			lines.push({ ...base, kind: 'contact', contactId: r.contact.id, contactFirst: r.contact.first_name ?? '', contactLast: r.contact.last_name ?? '', contactAvatar: r.contact.avatar?.src ?? null });
		} else if (r.type === 'deal.created' && r.deal) {
			lines.push({ ...base, kind: 'deal', dealId: r.deal.id, dealName: r.deal.name });
		}
	}
	return { lines: lines.map((line, i) => ({ ...line, last: i === lines.length - 1 })), total: page.total, phone, shown: perPage };
}
