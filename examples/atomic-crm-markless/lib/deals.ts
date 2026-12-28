// What the deals board (acrm/deals/DealList.tsx, DealListContent.tsx, DealColumn.tsx, DealCard.tsx) and a deal's
// dialog (DealShow.tsx) show, read on the server.
import { getList, getMany, getOne, type Row } from './data.ts';
import { CURRENCY, DEAL_CATEGORIES, type Labeled } from './config.ts';
import { configuration } from './configuration.ts';
import { dealsChartData, rememberedWidth, type DealsChartData } from './chart.ts';
import { formatRelativeDate } from './dates.ts';
import { wall } from './zone.ts';
import { paragraphs, richText } from './markdown.ts';
import { noteBlocks } from './note-blocks.ts';
import { readParams } from './list-params.ts';

export const DEAL_DEFAULTS = { sort: 'index', order: 'DESC' as const, perPage: 100 };

/** NumberField's compact currency: `$50.3K`. */
export const compactMoney = (amount: number, currency = CURRENCY) =>
	amount.toLocaleString('en-US', { notation: 'compact', style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumSignificantDigits: 3 });

/** dealUtils.formatDealCategories. */
export const categoryLabels = (categories: readonly string[] | null | undefined, choices: readonly Labeled[] = DEAL_CATEGORIES) =>
	(categories ?? []).map((v) => choices.find((c) => c.value === v)?.label ?? v).join(', ');

/** The contact option and list line: "CEO at Smith Corp", or either alone. */
export const contactPosition = (c: Row): string => (c.title && c.company_name ? `${c.title} at ${c.company_name}` : (c.title || c.company_name || ''));

const stageLabel = (value: string, stages: readonly Labeled[]) => stages.find((s) => s.value === value)?.label ?? '';

export interface DealCard {
	readonly id: number;
	readonly title: string;
	readonly hasCompany: boolean;
	readonly companyName: string;
	readonly companyLogo: string | null;
	readonly companyInitial: string;
	readonly line: string;
	readonly amount: string;
	/** The amount as a number, for its column's sum. */
	readonly value: number;
	readonly separator: string;
	readonly categories: string;
	/** For its dialog, until the rest is there. */
	readonly companyId: number;
	readonly closing: string;
	readonly past: boolean;
	readonly stage: string;
}
export interface DealColumn {
	readonly stage: string;
	readonly label: string;
	readonly total: string;
	readonly deals: DealCard[];
}

export async function dealsBoard(search: string) {
	const params = readParams(search, DEAL_DEFAULTS);
	const filter = { ...params.filter, 'archived_at@is': null };
	const [cfg, deals, contacts, archived] = await Promise.all([
		configuration(),
		getList('deals', { filter, sort: { field: params.sort, order: params.order }, pagination: { page: 1, perPage: params.perPage } }),
		getList('contacts', { pagination: { page: 1, perPage: 1 } }),
		getList('deals', { filter: { 'archived_at@not.is': null }, sort: { field: 'archived_at', order: 'DESC' }, pagination: { page: 1, perPage: 1000 } }),
	]);
	const companyIds = [...new Set([...deals.data, ...archived.data].map((d) => d.company_id).filter((c) => c != null))];
	const companies = new Map((await getMany('companies', companyIds)).map((c: Row) => [c.id, c]));
	const card = (d: Row): DealCard => {
		const company = d.company_id != null ? companies.get(d.company_id) : undefined;
		const categories = categoryLabels(d.categories, cfg.dealCategories);
		return {
			id: d.id,
			title: d.name ?? '',
			hasCompany: d.company_id != null,
			companyName: company?.name ?? '',
			companyLogo: (company?.logo?.src as string | undefined) ?? null,
			companyInitial: String(company?.name ?? '').charAt(0),
			line: d.company_id != null ? ' - ' : '',
			amount: d.amount != null ? compactMoney(Number(d.amount), cfg.currency) : '',
			value: Number(d.amount ?? 0),
			separator: d.amount != null && (d.categories ?? []).length ? ', ' : '',
			categories,
			companyId: company ? (company.id as number) : 0,
			closing: closingDate(d.expected_closing_date).text,
			past: closingDate(d.expected_closing_date).past,
			stage: stageLabel(d.stage, cfg.dealStages),
		};
	};
	const byStage = new Map<string, Row[]>(cfg.dealStages.map((s) => [s.value, []]));
	for (const d of deals.data) (byStage.get(d.stage) ?? byStage.get(cfg.dealStages[0]!.value)!).push(d);
	const columns: DealColumn[] = cfg.dealStages.map((s) => {
		const list = byStage.get(s.value)!.slice().sort((a, b) => a.index - b.index);
		return { stage: s.value, label: s.label, total: compactMoney(list.reduce((sum, d) => sum + Number(d.amount ?? 0), 0), cfg.currency), deals: list.map(card) };
	});
	const hasFilters = Object.keys(params.filter).length > 0;
	const shown = params.displayedFilters ?? {};
	const companyFilter = params.filter.company_id != null ? Number(params.filter.company_id) : null;
	const filterCompany = companyFilter != null ? await getOne('companies', companyFilter).catch(() => null) : null;
	const categoriesFilter = String(params.filter['categories@ov'] ?? '').match(/[^{}",]+/g) ?? [];
	return {
		params,
		currency: cfg.currency,
		columns,
		empty: !deals.data.length && !hasFilters,
		hasContacts: contacts.data.length > 0,
		archivedCount: archived.total,
		total: deals.data.length,
		showCompany: Boolean(shown.company_id),
		showCategories: Boolean(shown['categories@ov']),
		companyFilterName: filterCompany ? String(filterCompany.name) : '',
		categoriesFilter,
		categoryChoices: cfg.dealCategories,
		archived: archivedGroups(archived.data).map((g) => ({ ...g, deals: g.deals.map(card) })),
	};
}

/** DealArchivedList: archived deals grouped by the day they were archived, newest first. */
function archivedGroups(deals: Row[]): { key: string; title: string; deals: Row[] }[] {
	const groups = new Map<string, Row[]>();
	for (const d of deals) {
		const key = wall(d.archived_at).toDateString();
		groups.set(key, [...(groups.get(key) ?? []), d]);
	}
	return [...groups].map(([key, list]) => ({ key, title: relativeDay(key), deals: list }));
}

/** dealUtils.getRelativeTimeString. */
function relativeDay(dateString: string): string {
	const date = new Date(dateString);
	date.setHours(0, 0, 0, 0);
	const today = wall();
	today.setHours(0, 0, 0, 0);
	const days = Math.round((date.getTime() - today.getTime()) / 86400000);
	if (Math.abs(days) > 7) return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long' }).format(date);
	const text = new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(days, 'day');
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** dealUtils.formatISODateString and isPastISODateString. */
const ISO = /^\d{4}-\d{2}-\d{2}$/;
function closingDate(value: unknown): { text: string; past: boolean } {
	if (value == null) return { text: 'No closing date', past: false };
	if (typeof value !== 'string' || !ISO.test(value)) return { text: 'Invalid date', past: false };
	const [y, m, d] = value.split('-').map(Number) as [number, number, number];
	const date = new Date(y, m - 1, d);
	const today = wall();
	today.setHours(0, 0, 0, 0);
	return { text: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date), past: date < today };
}

export async function dealView(id: number, meId: number) {
	const [cfg, deal, notes] = await Promise.all([
		configuration(),
		getOne('deals', id),
		getList('deal_notes', { filter: { deal_id: id }, sort: { field: 'date', order: 'DESC' }, pagination: { page: 1, perPage: 25 } }),
	]);
	const [company, contacts, sales, blocks] = await Promise.all([
		deal.company_id != null ? getOne('companies', deal.company_id).catch(() => null) : Promise.resolve(null),
		(deal.contact_ids ?? []).length ? getMany('contacts_summary', deal.contact_ids) : Promise.resolve([] as Row[]),
		getMany('sales', [...new Set(notes.data.map((n) => n.sales_id).filter((s) => s != null && s !== meId))]),
		noteBlocks(notes.data.map((n) => n.text)),
	]);
	const saleName = new Map(sales.map((s: Row) => [s.id, `${s.first_name} ${s.last_name}`]));
	const closing = closingDate(deal.expected_closing_date);
	return {
		deal,
		name: deal.name ?? '',
		archived: Boolean(deal.archived_at),
		hasCompany: Boolean(company),
		companyId: company ? (company.id as number) : 0,
		companyName: company ? String(company.name ?? '') : '',
		companyLogo: company ? ((company.logo?.src as string | undefined) ?? null) : null,
		companyInitial: company ? String(company.name ?? '').charAt(0) : '',
		closing: closing.text,
		past: closing.past,
		hasAmount: deal.amount != null,
		amount: deal.amount != null ? compactMoney(Number(deal.amount), cfg.currency) : '',
		hasCategories: Boolean((deal.categories ?? []).length),
		categories: categoryLabels(deal.categories, cfg.dealCategories),
		stage: stageLabel(deal.stage, cfg.dealStages),
		hasContacts: Boolean((deal.contact_ids ?? []).length),
		contacts: contacts.map((c: Row) => {
			return {
				id: c.id as number,
				first: String(c.first_name ?? '').charAt(0).toUpperCase(),
				last: String(c.last_name ?? '').charAt(0).toUpperCase(),
				firstName: c.first_name ?? '',
				lastName: c.last_name ?? '',
				avatar: (c.avatar?.src as string | undefined) ?? null,
				position: contactPosition(c),
			};
		}),
		// The original sets this text from the browser, where a lone CR in `whitespace-pre-line` ends no extra line; in
		// server HTML the parser turns it into a newline, so `\n \r` (faker's paragraph break) would show a blank line.
		description: String(deal.description ?? '').replace(/\n[ \t]*\r/g, '\n'),
		notes: notes.data.map((n, i) => ({
			id: n.id as number,
			first: i === 0,
			who: n.sales_id === meId ? 'You added a note' : `${saleName.get(n.sales_id) ?? ''} added a note`,
			date: formatRelativeDate(n.date),
			hasStatus: false,
			statusLabel: '',
			statusColor: '',
			text: n.text ?? '',
			statusValue: '',
			dateValue: n.date as string,
			statuses: [],
			compact: i === 0 ? '' : String(n.text ?? '').replace(/\s+/g, ' ').trim(),
			paragraphs: blocks(n.text) ? [] : paragraphs(n.text),
			blocks: blocks(n.text),
			rich: blocks(n.text) ? '' : richText(n.text),
		})),
	};
}

/** What the edit dialog (DealEdit.tsx) starts from: the deal, its company, its contacts as the autocomplete's badges. */
export async function dealEditView(id: number) {
	const [deal, cfg] = await Promise.all([getOne('deals', id), configuration()]);
	const some = (deal.contact_ids ?? []).length > 0;
	const [company, contacts, offered] = await Promise.all([
		deal.company_id != null ? getOne('companies', deal.company_id).catch(() => null) : Promise.resolve(null),
		some ? getMany('contacts_summary', deal.contact_ids) : Promise.resolve([] as Row[]),
		// The first contacts the picker offers, which decide the order of the badges.
		some ? getList('contacts', { sort: { field: 'id', order: 'DESC' }, pagination: { page: 1, perPage: 25 }, select: ['id'] }).then((found) => found.data.map((c) => c.id as number)) : Promise.resolve([] as number[]),
	]);
	return {
		deal,
		offered,
		id: deal.id as number,
		title: `Deal ${deal.name ?? ''}`,
		stages: cfg.dealStages,
		categories: cfg.dealCategories,
		currency: cfg.currency,
		hasCompany: Boolean(company),
		companyId: company ? (company.id as number) : 0,
		companyName: company ? String(company.name) : '',
		companyLogo: company ? ((company.logo?.src as string | undefined) ?? null) : null,
		companyInitial: company ? String(company.name ?? '').charAt(0) : '',
		contacts: contacts.map((c: Row) => ({
			id: c.id as number,
			name: `${c.first_name ?? ''} ${c.last_name ?? ''}`,
			first: String(c.first_name ?? '').charAt(0).toUpperCase(),
			last: String(c.last_name ?? '').charAt(0).toUpperCase(),
			avatar: (c.avatar?.src as string | undefined) ?? null,
			position: contactPosition(c),
		})),
	};
}

/** To the minute, so that a page asking ahead asks the same (lib/ahead.ts). */
const sixMonthsAgo = () => new Date(new Date(new Date().setMonth(new Date().getMonth() - 6)).setSeconds(0, 0)).toISOString();

/** The dashboard's chart (dashboard/DealsChart.tsx): the last six months' deals, the stages' labels and the currency. */
export async function dealsChart(): Promise<DealsChartData> {
	const [deals, cfg] = await Promise.all([
		getList('deals', { pagination: { page: 1, perPage: 100 }, sort: { field: 'created_at', order: 'ASC' }, filter: { 'created_at@gte': sixMonthsAgo() } }),
		configuration(),
	]);
	const width = rememberedWidth(import.meta.env.SSR ? (await import('../server/client.ts')).cookies() : document.cookie);
	return { width, months: dealsChartData(deals.data as never), won: stageLabel('won', cfg.dealStages) || 'Won', lost: stageLabel('lost', cfg.dealStages) || 'Lost', currency: cfg.currency };
}
