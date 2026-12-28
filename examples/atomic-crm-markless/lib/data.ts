// The port's data provider: what the original's ra-supabase / ra-data-postgrest provider does, with the original's
// customisations (acrm/providers/supabase/dataProvider.ts): contacts and companies read through their summary views,
// `q` searched with ILIKE over the same columns, `asc,desc.nullslast` sorts. The query string it builds is the one the
// original sends to /rest/v1, sent to the port's /api/rest. On the server (a page's first render) the same query runs
// in-process with the page request's session; in the browser it is a fetch.
import { forgetLists } from './list-memory.ts';
import { loading } from './loading.ts';

export type Row = Record<string, any>;
export type Filter = Record<string, unknown>;
export interface Sort {
	readonly field: string;
	readonly order: 'ASC' | 'DESC';
}
export interface ListParams {
	readonly filter?: Filter;
	readonly sort?: Sort;
	readonly pagination?: { readonly page: number; readonly perPage: number };
	/** Only these columns; without it a row is read whole. */
	readonly select?: readonly string[];
	/** Read ahead of need: the header's Refresh sign does not turn for it. */
	readonly quiet?: boolean;
}
export interface ListResult<T = Row> {
	readonly data: T[];
	readonly total: number;
}

export class HttpError extends Error {
	readonly status: number;
	readonly body: unknown;
	constructor(message: string, status: number, body?: unknown) {
		super(message);
		this.status = status;
		this.body = body;
	}
}

const SEARCH: Record<string, string[]> = {
	contacts: ['first_name', 'last_name', 'company_name', 'title', 'email', 'phone', 'background'],
	contacts_summary: ['first_name', 'last_name'],
	companies: ['name', 'phone_number', 'website', 'zipcode', 'city', 'state_abbr'],
	sales: ['first_name', 'last_name'],
	deals: ['name', 'description'],
};
const READ_AS: Record<string, string> = { contacts: 'contacts_summary', companies: 'companies_summary' };

/** acrm's applyFullTextSearch: `q` becomes an `@or` of ILIKE on each column. */
function withSearch(resource: string, filter: Filter): Filter {
	const columns = SEARCH[resource];
	if (!columns || !filter.q) return filter;
	const { q, ...rest } = filter;
	const or: Filter = {};
	for (const column of columns) or[column === 'email' ? 'email_fts@ilike' : column === 'phone' ? 'phone_fts@ilike' : `${column}@ilike`] = q;
	return { ...rest, '@or': or };
}

/** ra-data-postgrest's parseFilters, default operator `eq`. */
export function filterParams(filter: Filter): [string, string][] {
	const out: [string, string][] = [];
	for (const [key, raw] of Object.entries(filter)) {
		if (raw === undefined) continue;
		const [name, op = 'eq'] = key.split('@') as [string, string?];
		if (op === 'or' || op === 'and') {
			const parts: string[] = [];
			for (const [k, v] of filterParams(raw as Filter)) parts.push(...[v].map((x) => `${k}.${x}`));
			out.push([op, `(${parts.join(',')})`]);
			continue;
		}
		if (op === 'like' || op === 'ilike') {
			for (const word of String(raw).trim().split(/\s+/)) out.push([name, `${op}.*${word}*`]);
			continue;
		}
		const values = Array.isArray(raw) && op !== 'cs' && op !== 'ov' && op !== 'cd' ? raw : [raw];
		for (const v of values) out.push([name, `${op}.${Array.isArray(v) ? `{${v.join(',')}}` : v}`]);
	}
	return out;
}

const orderOf = (sort?: Sort) => (sort ? `${sort.field}.${sort.order === 'ASC' ? 'asc' : 'desc.nullslast'}` : undefined);

export function listQuery(params: ListParams): string {
	const q = new URLSearchParams();
	const { page = 1, perPage = 10 } = params.pagination ?? {};
	q.set('offset', String((page - 1) * perPage));
	q.set('limit', String(perPage));
	for (const [k, v] of filterParams(params.filter ?? {})) q.append(k, v);
	const order = orderOf(params.sort);
	if (order) q.set('order', order);
	if (params.select) q.set('select', params.select.join(','));
	return q.toString();
}

async function request(path: string, { quiet, ...init }: RequestInit & { count?: boolean; quiet?: boolean } = {}): Promise<{ body: any; total?: number }> {
	const headers: Record<string, string> = { ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.count ? { prefer: 'count=exact' } : {}) };
	const asked = fetch(path, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) }, credentials: 'same-origin' });
	const res = await (quiet ? asked : loading(asked));
	const text = await res.text();
	const body = text ? JSON.parse(text) : null;
	// What was asked for ahead may be from before it (lib/deal-ahead.ts).
	if (init.method && path !== '/api/rpc/global_search') dispatchEvent(new CustomEvent('atomicwrote', { detail: path }));
	if (!res.ok) throw new HttpError(body?.message ?? body?.msg ?? res.statusText, res.status, body);
	const range = res.headers.get('content-range');
	return { body, ...(range ? { total: Number(range.split('/')[1]) } : {}) };
}

export async function getList<T = Row>(resource: string, params: ListParams = {}): Promise<ListResult<T>> {
	const target = READ_AS[resource] ?? resource;
	const query = listQuery({ ...params, filter: withSearch(resource, params.filter ?? {}) });
	if (import.meta.env.SSR) return (await import('../server/client.ts')).list(target, query) as Promise<ListResult<T>>;
	const { body, total } = await request(`/api/rest/${target}?${query}`, { count: true, quiet: params.quiet });
	return { data: body, total: total ?? body.length };
}

export async function getOne<T = Row>(resource: string, id: number | string): Promise<T> {
	const target = READ_AS[resource] ?? resource;
	const query = `id=eq.${id}`;
	const rows = import.meta.env.SSR ? (await (await import('../server/client.ts')).list(target, query)).data : (await request(`/api/rest/${target}?${query}`)).body;
	if (!rows[0]) {
		// Reached by a link in the browser: the server decides, as for a typed address (middleware/request.ts).
		if (!import.meta.env.SSR && location.pathname.startsWith(`/${resource}/`)) location.reload();
		throw new HttpError('ra.notification.item_doesnt_exist', 404);
	}
	return rows[0] as T;
}

export async function getMany<T = Row>(resource: string, ids: readonly (number | string)[]): Promise<T[]> {
	if (!ids.length) return [];
	const target = READ_AS[resource] ?? resource;
	const query = `id=in.(${ids.join(',')})`;
	return import.meta.env.SSR ? ((await (await import('../server/client.ts')).list(target, query)).data as T[]) : (await request(`/api/rest/${target}?${query}`)).body;
}

export async function getManyReference<T = Row>(resource: string, target: string, id: number | string, params: ListParams = {}): Promise<ListResult<T>> {
	return getList<T>(resource, { ...params, filter: { ...params.filter, [target]: id } });
}

export async function create<T = Row>(resource: string, data: Row): Promise<T> {
	const { body } = await request(`/api/rest/${resource}`, { method: 'POST', body: JSON.stringify(data), headers: { prefer: 'return=representation' } });
	return body?.[0] as T;
}

export async function update<T = Row>(resource: string, id: number | string, data: Row): Promise<T> {
	const { body } = await request(`/api/rest/${resource}?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(data), headers: { prefer: 'return=representation' } });
	return body?.[0] as T;
}

export async function remove(resource: string, id: number | string): Promise<Row> {
	const { body } = await request(`/api/rest/${resource}?id=eq.${id}`, { method: 'DELETE', headers: { prefer: 'return=representation' } });
	return body?.[0];
}

export async function removeMany(resource: string, ids: readonly (number | string)[]): Promise<Row[]> {
	const { body } = await request(`/api/rest/${resource}?id=in.(${ids.join(',')})`, { method: 'DELETE', headers: { prefer: 'return=representation' } });
	return body;
}

export async function globalSearch(query: string, resources: readonly string[], maxResults: number): Promise<Row[]> {
	const { body } = await request('/api/rpc/global_search', { method: 'POST', body: JSON.stringify({ query, resources, max_results: maxResults }) });
	return body ?? [];
}

export async function mergeContacts(loserId: number, winnerId: number): Promise<Row> {
	return (await request('/api/functions/v1/merge_contacts', { method: 'POST', body: JSON.stringify({ loserId, winnerId }) })).body;
}

/** A further page of the activity log: `at` counts from 1. */
export async function activity<Page>(at: number, count: number, companyId?: number, phone?: boolean): Promise<Page> {
	return (await request(`/api/activity?at=${at}&count=${count}${companyId ? `&company=${companyId}` : ''}${phone ? '&phone=1' : ''}`)).body;
}

/** A company's contacts in another order, as its tab shows them. */
export async function sortedContacts<Rows>(companyId: number, field: string, order: string): Promise<Rows> {
	return (await request(`/api/company-contacts?company=${companyId}&sort=${field}&order=${order}`)).body;
}

/** What was written, as the server gives it back; an answer without it is a failure. */
export function written<T>(row: T | null | undefined): T {
	if (!row) throw new HttpError('ra.notification.http_error', 204);
	return row;
}

/** The fields of `data` that are not as they were `before`: only these are sent, so what another has changed meanwhile stays. */
export function changesOf(before: Row, data: Row): Row {
	// (A field gives every line's end back as one sign; a row of a list may have its parts in another order.)
	const sorted = (_: string, value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : typeof value === 'string' ? value.replace(/\r\n?/g, '\n') : value);
	const plain = (value: unknown) => (value === undefined || value === '' || (Array.isArray(value) && !value.length) ? 'null' : JSON.stringify(value, sorted));
	return Object.fromEntries(Object.entries(data).filter(([name, value]) => plain(value) !== plain(before[name])));
}

/** A note, with what adding it changes in its contact or deal. */
export async function addNote(resource: 'contact_notes' | 'deal_notes', note: Row): Promise<Row> {
	return written((await request('/api/functions/v1/add_note', { method: 'POST', body: JSON.stringify({ resource, note }) })).body);
}

/** A deal put in `stage`, in the place of the deal `at` (none: after the last). */
export async function moveDeal(dealId: number, stage: string, at: number | null): Promise<void> {
	await request('/api/functions/v1/move_deal', { method: 'POST', body: JSON.stringify({ dealId, stage, at }) });
}

/** An answer without the user is a failure (dataProvider.ts's salesCreate, salesUpdate). */
function saleOf({ body }: { body: any }, failed: string): Row {
	if (!body?.data) throw new Error(failed);
	return body.data;
}

export async function salesCreate(data: Row): Promise<Row> {
	return saleOf(await request('/api/functions/v1/users', { method: 'POST', body: JSON.stringify(data) }), 'Failed to create the user');
}

export async function salesUpdate(id: number, data: Row): Promise<Row> {
	return saleOf(await request('/api/functions/v1/users', { method: 'PATCH', body: JSON.stringify({ sales_id: id, ...data }) }), 'Failed to update account manager');
}

export async function updatePassword(): Promise<void> {
	await request('/api/functions/v1/update_password', { method: 'PATCH', body: '{}' });
}

export async function getConfiguration(): Promise<Row> {
	if (import.meta.env.SSR) return (await import('../server/client.ts')).configuration();
	const { body } = await request('/api/rest/configuration?id=eq.1');
	return body[0]?.config ?? {};
}

export async function updateConfiguration(config: Row): Promise<Row> {
	const { body } = await request('/api/rest/configuration?id=eq.1', { method: 'PATCH', body: JSON.stringify({ config }) });
	return body?.[0]?.config ?? config;
}

/** Uploads a picture to the port's file store, which judges its type from the bytes; the answer's `src` is where it is served. */
export async function uploadFile(file: File): Promise<{ src: string; path: string; type: string }> {
	const res = await fetch('/api/files', { method: 'POST', body: file });
	if (!res.ok) throw new HttpError('Failed to upload attachment', res.status);
	return res.json();
}

// ---------- the session ----------

export interface Identity {
	readonly id: number;
	readonly first_name: string;
	readonly last_name: string;
	readonly email: string;
	readonly administrator: boolean;
	readonly avatar: { src?: string } | null;
	readonly disabled: boolean;
	readonly user_id: string;
	readonly secondary_emails?: string[];
}

/** The signed-in sale, or null. */
export async function identity(): Promise<Identity | null> {
	if (import.meta.env.SSR) return (await import('../server/client.ts')).identity();
	const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
	if (!res.ok) return null;
	return (await res.json()).sale;
}

export async function login(email: string, password: string): Promise<Identity> {
	return (await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })).body.sale;
}

export async function logout(): Promise<void> {
	await fetch('/api/auth/logout', { method: 'POST' });
	dispatchEvent(new CustomEvent('atomicwrote', { detail: '/api/auth/logout' }));
	forgetLists();
}

export async function signUp(data: { email: string; password: string; first_name: string; last_name: string }): Promise<Identity> {
	return (await request('/api/auth/signup', { method: 'POST', body: JSON.stringify(data) })).body.sale;
}

export async function recoverPassword(email: string): Promise<void> {
	await request('/api/auth/recover', { method: 'POST', body: JSON.stringify({ email }) });
}

export async function setPassword(token: string, password: string): Promise<Identity> {
	return (await request('/api/auth/set-password', { method: 'POST', body: JSON.stringify({ token, password }) })).body.sale;
}
