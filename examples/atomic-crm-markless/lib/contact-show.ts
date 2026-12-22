// What a contact's page (acrm/contacts/ContactShow.tsx, ContactAside.tsx, notes/Note.tsx) shows, read on the server.
import { getList, getMany, getOne, type Row } from './data.ts';
import { formatRelativeDate } from './dates.ts';
import { wall } from './zone.ts';
import { configuration } from './configuration.ts';
import { hexToRgb, tagStyle } from './contacts.ts';

// ContactPersonalInfo.tsx: an extension ("x123", "ext. 123") becomes a pause, which dialers send once connected.
const telHref = (number: string) => `tel:${number.replace(/\s*(?:x|ext\.?)\s*(\d+)\s*$/i, ',$1').replace(/[^\d+,]/g, '')}`;
const GENDERS: Record<string, string> = { male: 'He/Him', female: 'She/Her', nonbinary: 'They/Them' };
const longDate = (v: string) => new Intl.DateTimeFormat('en', { year: 'numeric', month: 'long', day: 'numeric' }).format(wall(v));

/** react-markdown's paragraphs for the faker text the notes hold: a line of only spaces ends a paragraph. */
export function paragraphs(text: string | null | undefined): { key: number; text: string }[] {
	return (text ?? '').split(/\n[ \t\r]*\n|\n[ \t]+\r?/).map((p) => p.replace(/\r/g, '').trim()).filter(Boolean).map((p, key) => ({ key, text: p }));
}

export async function contactPage(id: number, meId: number) {
	const cfg = await configuration();
	const contact = await getOne('contacts', id);
	const [company, notes, tags] = await Promise.all([
		contact.company_id != null ? getOne('companies', contact.company_id).catch(() => null) : Promise.resolve(null),
		getList('contact_notes', { filter: { contact_id: id }, sort: { field: 'date', order: 'DESC' }, pagination: { page: 1, perPage: 25 } }),
		getList('tags', { pagination: { page: 1, perPage: 100 }, sort: { field: 'name', order: 'ASC' } }),
	]);
	const sales = await getMany('sales', [...new Set([contact.sales_id, ...notes.data.map((n) => n.sales_id)].filter((s) => s != null && s !== meId))]);
	const saleName = new Map(sales.map((s: Row) => [s.id, `${s.first_name} ${s.last_name}`]));
	const status = cfg.noteStatuses.find((s) => s.value === contact.status);
	const mine = new Set((contact.tags ?? []) as number[]);
	return {
		noteStatuses: cfg.noteStatuses,
		taskTypes: cfg.taskTypes,
		contact,
		name: `${contact.first_name} ${contact.last_name}`,
		first: (contact.first_name ?? '').charAt(0).toUpperCase(),
		last: (contact.last_name ?? '').charAt(0).toUpperCase(),
		position: contact.title && company ? `${contact.title} at ` : (contact.title ?? ''),
		avatarSrc: (contact.avatar?.src as string | undefined) ?? null,
		hasCompany: Boolean(company),
		companyId: company ? (company.id as number) : 0,
		companyName: company ? (company.name as string) : '',
		companyLogo: company ? ((company.logo?.src as string | undefined) ?? null) : null,
		companyInitial: company ? String(company.name ?? '').charAt(0) : '',
		statusValue: contact.status ?? '',
		statusLabel: status?.label ?? '',
		company: company ? { id: company.id as number, name: company.name as string, logo: (company.logo?.src as string | undefined) ?? null, initial: String(company.name ?? '').charAt(0) } : null,
		status: status ? { value: status.value, label: status.label, color: hexToRgb(status.color) } : null,
		emails: ((contact.email_jsonb ?? []) as { email: string; type: string }[]).map((e, key) => ({ key, ...e })),
		phones: ((contact.phone_jsonb ?? []) as { number: string; type: string }[]).map((p, key) => ({ key, ...p, href: telHref(p.number) })),
		gender: GENDERS[contact.gender] ?? '',
		genderValue: String(contact.gender ?? ''),
		newsletter: Boolean(contact.has_newsletter),
		background: contact.background ?? '',
		addedOn: contact.first_seen ? `Added on ${longDate(contact.first_seen)}` : '',
		lastActivity: contact.last_seen ? `Last activity on ${longDate(contact.last_seen)}` : '',
		followedBy: contact.sales_id == null ? '' : contact.sales_id === meId ? 'Followed by you' : `Followed by ${saleName.get(contact.sales_id) ?? ''}`,
		linkedin: contact.linkedin_url ?? '',
		tags: tags.data.filter((t) => mine.has(t.id)).map((t) => ({ id: t.id as number, name: t.name as string, style: tagStyle(t.color) })),
		otherTags: tags.data.filter((t) => !mine.has(t.id)).map((t) => ({ id: t.id as number, name: t.name as string, style: tagStyle(t.color) })),
		notes: notes.data.map((n, i) => {
			const s = cfg.noteStatuses.find((x) => x.value === n.status);
			return {
				id: n.id as number,
				first: i === 0,
				who: n.sales_id === meId ? 'You added a note' : `${saleName.get(n.sales_id) ?? ''} added a note`,
				status: s ? { label: s.label, color: hexToRgb(s.color) } : null,
				hasStatus: Boolean(s),
				statusLabel: s?.label ?? '',
				statusColor: s ? `background-color: ${hexToRgb(s.color)};` : '',
				date: formatRelativeDate(n.date),
				text: n.text ?? '',
				statusValue: n.status ?? '',
				dateValue: n.date as string,
				statuses: cfg.noteStatuses,
				compact: i === 0 ? '' : String(n.text ?? '').replace(/\s+/g, ' ').trim(),
				paragraphs: paragraphs(n.text),
			};
		}),
		notesTotal: notes.total,
		mergeLoser: {
			id: contact.id as number,
			firstName: contact.first_name ?? '',
			lastName: contact.last_name ?? '',
			emails: ((contact.email_jsonb ?? []) as unknown[]).length,
			phones: ((contact.phone_jsonb ?? []) as unknown[]).length,
			option: {
				id: contact.id as number,
				name: `${contact.first_name ?? ''} ${contact.last_name ?? ''}`,
				first: (contact.first_name ?? '').charAt(0).toUpperCase(),
				last: (contact.last_name ?? '').charAt(0).toUpperCase(),
				avatar: (contact.avatar?.src as string | undefined) ?? null,
				position: contact.title && company ? `${contact.title} at ${company.name}` : (contact.title || (company ? String(company.name) : '')),
			},
		},
		taskCount: `${contact.nb_tasks ?? 0} ${(contact.nb_tasks ?? 0) === 1 ? 'task' : 'tasks'}`,
		mobileNotes: notes.data.map((n) => {
			const s = cfg.noteStatuses.find((x) => x.value === n.status);
			return {
				id: n.id as number,
				who: n.sales_id === meId ? 'Me' : (saleName.get(n.sales_id) ?? ''),
				hasStatus: Boolean(s),
				statusLabel: s?.label ?? '',
				statusColor: s ? `background-color: ${hexToRgb(s.color)};` : '',
				date: formatRelativeDate(n.date),
				text: String(n.text ?? '').replace(/\s+/g, ' ').trim(),
			};
		}),
	};
}
