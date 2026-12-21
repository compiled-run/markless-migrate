// What the contacts list (acrm/contacts/ContactList*.tsx) shows for its parameters: the filter buttons with their
// values, the rows, the tag badges; built on the server for each address (lib/list-params.ts).
import { getList, getMany, type Row } from './data.ts';
import { formatRelativeDate } from './dates.ts';
import { configuration } from './configuration.ts';
import { isSelected, pageItems, readParams, type ListParams } from './list-params.ts';
import { t } from './i18n.ts';
import { instant, wall } from './zone.ts';

export const CONTACT_DEFAULTS = { sort: 'last_seen', order: 'DESC', perPage: 25 } as const;

const endOfYesterday = () => {
	const d = wall();
	return instant(new Date(d.getFullYear(), d.getMonth(), d.getDate())).getTime() - 1;
};
const startOfWeek = () => {
	const d = wall();
	return instant(new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()));
};
const startOfMonth = (back = 0) => {
	const d = wall();
	return instant(new Date(d.getFullYear(), d.getMonth() - back, 1));
};
const startOfLastMonth = () => startOfMonth(1);

export interface FilterButton {
	readonly key: string;
	readonly label: string;
	readonly value: Record<string, unknown>;
	readonly active: boolean;
	readonly color?: string;
	readonly tagStyle?: string;
}

export function lastSeenFilters(filter: Record<string, unknown>): FilterButton[] {
	const b = (key: string, label: string, value: Record<string, unknown>) => ({ key, label, value, active: isSelected(value, filter) });
	return [
		b('today', 'Today', { 'last_seen@gte': new Date(endOfYesterday()).toISOString(), 'last_seen@lte': undefined }),
		b('this_week', 'This week', { 'last_seen@gte': startOfWeek().toISOString(), 'last_seen@lte': undefined }),
		b('before_this_week', 'Before this week', { 'last_seen@gte': undefined, 'last_seen@lte': startOfWeek().toISOString() }),
		b('before_this_month', 'Before this month', { 'last_seen@gte': undefined, 'last_seen@lte': startOfMonth().toISOString() }),
		b('before_last_month', 'Before last month', { 'last_seen@gte': undefined, 'last_seen@lte': startOfLastMonth().toISOString() }),
	];
}

export const tagStyle = (color: string) => `background-color: ${hexToRgb(color)}; color: contrast-color(${hexToRgb(color)});`;
export function hexToRgb(hex: string): string {
	const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
	return m ? `rgb(${parseInt(m[1]!, 16)}, ${parseInt(m[2]!, 16)}, ${parseInt(m[3]!, 16)})` : hex;
}

export interface ContactRow {
	readonly id: number;
	readonly name: string;
	readonly first: string;
	readonly last: string;
	readonly avatar: string | null;
	readonly hasSubtitle: boolean;
	readonly position: string;
	readonly company: string;
	readonly tasks: string;
	readonly taskCount: string;
	readonly tags: { id: number; name: string; style: string }[];
	readonly lastSeen: string | null;
	readonly lastActivity: string;
	readonly status: { label: string; color: string } | null;
}

export async function contactsPage(search: string, meId: number) {
	const cfg = await configuration();
	const params: ListParams = readParams(search, CONTACT_DEFAULTS);
	const [page, tags, sales] = await Promise.all([
		getList('contacts', { filter: params.filter, sort: { field: params.sort, order: params.order }, pagination: { page: params.page, perPage: params.perPage } }),
		getList('tags', { pagination: { page: 1, perPage: 10 }, sort: { field: 'name', order: 'ASC' } }),
		getList('sales', { pagination: { page: 1, perPage: 100 }, sort: { field: 'last_name', order: 'ASC' }, filter: { 'disabled@neq': true } }),
	]);
	const companies = await getMany('companies', [...new Set(page.data.map((c) => c.company_id).filter((id) => id != null))]);
	const contactTags = await getMany('tags', [...new Set(page.data.flatMap((c) => c.tags ?? []))]);
	const companyName = new Map(companies.map((c) => [c.id, c.name as string]));
	const tagById = new Map(contactTags.map((tag) => [tag.id, tag]));
	const rows: ContactRow[] = page.data.map((c: Row) => {
		const status = cfg.noteStatuses.find((s) => s.value === c.status);
		return {
			id: c.id,
			name: `${c.first_name} ${c.last_name ?? ''}`,
			first: (c.first_name ?? '').charAt(0).toUpperCase(),
			last: (c.last_name ?? '').charAt(0).toUpperCase(),
			avatar: c.avatar?.src ?? null,
			hasSubtitle: Boolean(c.title || c.company_id != null || c.nb_tasks),
			position: c.title && c.company_id != null ? `${c.title} at ` : (c.title ?? ''),
			company: c.company_id != null ? (companyName.get(c.company_id) ?? '') : '',
			tasks: c.nb_tasks ? ` - ${t('crm.common.task_count', { smart_count: c.nb_tasks })}` : '',
			taskCount: c.nb_tasks ? t('crm.common.task_count', { smart_count: c.nb_tasks }) : '',
			tags: [...(c.tags ?? [])].sort((a: number, b: number) => a - b).flatMap((id: number) => {
				const tag = tagById.get(id);
				return tag ? [{ id, name: tag.name, style: `${tagStyle(tag.color)} border: 0px;` }] : [];
			}),
			lastSeen: c.last_seen ?? null,
			lastActivity: c.last_seen ? t('crm.common.last_activity_with_date', { date: formatRelativeDate(c.last_seen) }) : '',
			status: status ? { label: status.label, color: hexToRgb(status.color) } : null,
		};
	});
	const f = params.filter;
	const statusButtons: FilterButton[] = cfg.noteStatuses.map((s) => ({ key: s.value, label: s.label, value: { status: s.value }, active: isSelected({ status: s.value }, f), color: hexToRgb(s.color) }));
	const tagButtons: FilterButton[] = tags.data.map((tag) => ({ key: String(tag.id), label: tag.name, value: { 'tags@cs': `{${tag.id}}` }, active: isSelected({ 'tags@cs': `{${tag.id}}` }, f), tagStyle: tagStyle(tag.color) }));
	const others = sales.data.filter((s) => s.id !== meId);
	const managerButtons: FilterButton[] = [
		{ key: 'me', label: 'Me', value: { sales_id: meId }, active: isSelected({ sales_id: meId }, f) },
		...others.map((s) => ({ key: String(s.id), label: `${s.first_name} ${s.last_name}`, value: { sales_id: s.id }, active: isSelected({ sales_id: s.id }, f) })),
	];
	const start = (params.page - 1) * params.perPage + 1;
	const end = Math.min(params.page * params.perPage, page.total);
	return {
		params,
		rows,
		total: page.total,
		range: page.total ? `${start}-${end} of ${page.total}` : '',
		pages: pageItems(params.page, page.total, params.perPage).map((p) => ({ ...p, active: p.n === params.page })),
		hasPrev: params.page > 1,
		hasNext: params.page * params.perPage < page.total,
		lastSeen: lastSeenFilters(f),
		statuses: statusButtons,
		tags: tagButtons,
		withTasks: isSelected({ 'nb_tasks@gt': 0 }, f),
		managers: managerButtons,
		managedByMe: isSelected({ sales_id: meId }, f),
		// ContactListFilterSummary: the filters set, in the sheet's order, each removing itself; one field per kind of
		// label, the others empty
		activeFilters: [
			...lastSeenFilters(f).map((b) => ({ ...b, kind: 'text' })),
			...statusButtons.map((b) => ({ ...b, kind: 'status' })),
			...tagButtons.map((b) => ({ ...b, kind: 'tag' })),
			{ key: 'tasks', label: 'With pending tasks', value: { 'nb_tasks@gt': 0 }, active: isSelected({ 'nb_tasks@gt': 0 }, f), kind: 'text' },
			{ key: 'mine', label: 'Managed by me', value: { sales_id: meId }, active: isSelected({ sales_id: meId }, f), kind: 'text' },
		]
			.filter((b) => b.active)
			.map((b: FilterButton & { kind: string }) => ({
				key: b.key,
				value: b.value,
				text: b.kind === 'text' ? b.label : '',
				status: b.kind === 'status' ? b.label : '',
				statusStyle: b.kind === 'status' ? `background-color: ${b.color};` : '',
				tag: b.kind === 'tag' ? b.label : '',
				tagStyle: b.kind === 'tag' ? (b.tagStyle ?? '') : '',
			})),
		activeCount: Object.keys(f).filter((k) => k !== 'q').length,
		sortLabel: `Sort by ${({ first_name: 'first name', last_name: 'last name', last_seen: 'last seen' } as Record<string, string>)[params.sort] ?? params.sort} ${params.order === 'ASC' ? 'ascending' : 'descending'}`,
		q: String(f.q ?? ''),
	};
}
