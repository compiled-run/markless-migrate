// Writes through the PostgREST resources (POST, PATCH, DELETE), with the original's triggers as app code in the same
// transaction: sales_id from the session (set_sales_id_default), lower-cased contact emails (lowercase_email_jsonb),
// avatar and logo lookups (handle_contact_saved, handle_company_saved), a note's date moving its contact's last_seen
// (handle_contact_note_created_or_updated), tag removal from contacts (ON DELETE CASCADE on contact_tags), and the
// arrays of the original written to their join tables.
import type { Db, Param, Row } from './db.ts';
import { companyLogo, contactAvatar } from './lookups.ts';
import { getById, matchingIds, QueryError, resourceOf } from './rest.ts';
import { TABLES, type Table, type TableName } from './schema.ts';
import { companySearch, contactSearch, dealSearch, noteSearch, taskSearch } from './search.ts';
import type { Sale } from './auth.ts';

const SALES_DEFAULT = new Set<TableName>(['companies', 'contacts', 'contact_notes', 'deals', 'deal_notes', 'tasks']);
const ARRAYS: Partial<Record<TableName, Record<string, { table: string; key: string; value: string }>>> = {
	contacts: { tags: { table: 'contact_tags', key: 'contact_id', value: 'tag_id' } },
	deals: { contact_ids: { table: 'deal_contacts', key: 'deal_id', value: 'contact_id' }, categories: { table: 'deal_categories', key: 'deal_id', value: 'category' } },
};
const DERIVED = new Set(['search_name', 'search_text', 'email_fts', 'phone_fts']);

function toParam(table: TableName, column: string, value: unknown): Param {
	const def = (TABLES[table] as Table)[column];
	if (value === undefined || value === null) return null;
	if (def?.type === 'json') return typeof value === 'string' ? value : JSON.stringify(value);
	if (def?.type === 'bool') return Boolean(value);
	if (def?.type === 'time') {
		const d = new Date(value as string);
		if (Number.isNaN(d.valueOf())) throw new QueryError(`invalid input syntax for type timestamp with time zone: "${value}"`);
		return d.toISOString();
	}
	if (def?.type === 'date') return String(value).slice(0, 10);
	if (def && ['int', 'bigint', 'id'].includes(def.type)) return value === '' ? null : Number(value);
	return value as Param;
}

/** The columns of `data` the table has (arrays and the app's derived columns aside). */
function columnsOf(table: TableName, data: Row): Row {
	const out: Row = {};
	const cols = TABLES[table] as Table;
	for (const [k, v] of Object.entries(data)) if (cols[k] && !DERIVED.has(k) && k !== 'id') out[k] = v;
	return out;
}

const parseJson = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v);

/** The full row after a change, as stored, for the derived columns. */
async function storedRow(db: Db, table: TableName, id: number): Promise<Row> {
	const row = (await db.get(`select * from "${table}" where id = ?`, [id])) ?? {};
	for (const [k, def] of Object.entries(TABLES[table] as Table)) if (def.type === 'json' && row[k] != null) row[k] = parseJson(row[k]);
	return row;
}

async function refreshDerived(db: Db, table: TableName, id: number): Promise<void> {
	const row = await storedRow(db, table, id);
	let derived: Row | undefined;
	if (table === 'contacts') derived = contactSearch(row);
	else if (table === 'companies') derived = companySearch(row);
	else if (table === 'deals') {
		const cats = await db.all<{ category: string }>('select category from deal_categories where deal_id = ? order by position', [id]);
		derived = dealSearch(row, cats.map((c) => c.category));
	} else if (table === 'tasks') derived = taskSearch(row);
	else if (table === 'contact_notes' || table === 'deal_notes') derived = noteSearch(row);
	if (!derived) return;
	const keys = Object.keys(derived);
	await db.run(`update "${table}" set ${keys.map((k) => `"${k}" = ?`).join(', ')} where id = ?`, [...keys.map((k) => derived![k] as Param), id]);
}

async function writeArrays(db: Db, table: TableName, id: number, data: Row): Promise<void> {
	for (const [name, a] of Object.entries(ARRAYS[table] ?? {})) {
		if (!(name in data)) continue;
		const values = (data[name] as unknown[] | null) ?? [];
		await db.run(`delete from ${a.table} where ${a.key} = ?`, [id]);
		const seen = new Set<string>();
		let position = 0;
		for (const v of values) {
			if (seen.has(String(v))) continue;
			seen.add(String(v));
			await db.run(`insert into ${a.table} (${a.key}, ${a.value}, position) values (?, ?, ?)`, [id, v as Param, position++]);
		}
	}
}

function lowerEmails(data: Row): void {
	if (Array.isArray(data.email_jsonb)) data.email_jsonb = data.email_jsonb.map((e) => ({ ...(e as object), email: String((e as { email?: string }).email ?? '').toLowerCase() }));
	else if (data.email_jsonb === null) return;
}

/** Before insert or update of one row: the original's BEFORE triggers. `old` is the stored row on update. */
async function beforeSave(db: Db, table: TableName, data: Row, old: Row | undefined, sale: Sale | undefined): Promise<void> {
	if (!old && SALES_DEFAULT.has(table) && (data.sales_id === undefined || data.sales_id === null) && sale) data.sales_id = sale.id;
	if (table === 'contacts') {
		if ('email_jsonb' in data) lowerEmails(data);
		const merged = { ...old, ...data };
		const avatar = merged.avatar === undefined ? null : merged.avatar;
		const emailsChanged = !old || JSON.stringify(old.email_jsonb ?? null) !== JSON.stringify(merged.email_jsonb ?? null);
		if (avatar === null && (!old || emailsChanged || old.avatar !== null)) {
			const found = await contactAvatar(db, Array.isArray(merged.email_jsonb) ? (merged.email_jsonb as { email: string }[]) : []);
			if (found) data.avatar = { src: found };
		}
	}
	if (table === 'companies') {
		const merged = { ...old, ...data };
		if ((merged.logo ?? null) === null) {
			const logo = await companyLogo(db, (merged.website as string | null) ?? null);
			if (logo) data.logo = { src: logo, title: 'Company favicon' };
		}
	}
	if (table === 'companies' && !old && !data.created_at) data.created_at = new Date().toISOString();
	if (table === 'deals' && !old) {
		data.created_at ??= new Date().toISOString();
		data.updated_at ??= new Date().toISOString();
	}
	if (table === 'tasks' && !old) data.created_at ??= new Date().toISOString();
	if ((table === 'contact_notes' || table === 'deal_notes') && !old) {
		data.date ??= new Date().toISOString();
		data.attachments ??= [];
	}
}

/** After insert: handle_contact_note_created_or_updated (the original's trigger runs on insert only). */
async function afterInsert(db: Db, table: TableName, row: Row): Promise<void> {
	if (table === 'contact_notes' && row.date) {
		await db.run('update contacts set last_seen = ? where id = ? and last_seen < ?', [toParam('contacts', 'last_seen', row.date), Number(row.contact_id), toParam('contacts', 'last_seen', row.date)]);
	}
}

/**
 * The table a write goes to, when `sale` may make it: the original's row-level security (supabase/schemas/05_policies.sql),
 * here so that no route can leave it out. Any signed-in user writes the CRM's records. No one writes `sales` this way
 * (only the users function does). The configuration is inserted and updated by an administrator, and deleted by no one:
 * the original has no policy for that. `sale` is undefined only for the test-only endpoint (api/e2e).
 */
function tableFor(action: 'insert' | 'update' | 'delete', resource: string, sale: Sale | undefined): TableName {
	const r = resourceOf(resource);
	// The original's views (contacts_summary, companies_summary, ...) join and count: Postgres cannot write to them.
	if (!r.table || r.table !== resource) throw new QueryError(`cannot ${action} on "${resource}"`);
	const denied = () => Object.assign(new QueryError(`new row violates row-level security policy for table "${resource}"`), { status: 403, code: '42501' });
	if (r.table === 'sales') throw denied();
	if (r.table === 'configuration' && (action === 'delete' || !sale?.administrator)) throw denied();
	return r.table;
}

export async function insertRows(db: Db, resource: string, body: Row | Row[], sale: Sale | undefined): Promise<Row[]> {
	const table = tableFor('insert', resource, sale);
	const items = Array.isArray(body) ? body : [body];
	return db.tx(async (tx) => {
		const out: Row[] = [];
		for (const item of items) {
			const data: Row = { ...item };
			await beforeSave(tx, table, data, undefined, sale);
			const cols = columnsOf(table, data);
			if (item.id !== undefined && item.id !== null && (TABLES[table] as Table).id) cols.id = item.id;
			const names = Object.keys(cols);
			const values = names.map((n) => toParam(table, n, cols[n]));
			const sql = names.length ? `insert into "${table}" (${names.map((n) => `"${n}"`).join(', ')}) values (${names.map(() => '?').join(', ')}) returning id` : `insert into "${table}" default values returning id`;
			const inserted = await tx.get<{ id: number }>(sql, values);
			const id = Number(inserted!.id);
			await writeArrays(tx, table, id, data);
			await refreshDerived(tx, table, id);
			await afterInsert(tx, table, { ...data, id });
			out.push((await getById(tx, resource, id))!);
		}
		return out;
	});
}

export async function updateRows(db: Db, resource: string, search: URLSearchParams, body: Row, sale: Sale | undefined): Promise<Row[]> {
	const table = tableFor('update', resource, sale);
	return db.tx(async (tx) => {
		const ids = await matchingIds(tx, resource, search);
		const out: Row[] = [];
		for (const id of ids) {
			const old = await storedRow(tx, table, id);
			if (table === 'contacts') old.avatar = old.avatar ?? null;
			const data: Row = { ...body };
			delete data.id;
			await beforeSave(tx, table, data, old, sale);
			if (table === 'deals' && !('updated_at' in body)) data.updated_at = data.updated_at ?? old.updated_at;
			const cols = columnsOf(table, data);
			const names = Object.keys(cols);
			if (names.length) await tx.run(`update "${table}" set ${names.map((n) => `"${n}" = ?`).join(', ')} where id = ?`, [...names.map((n) => toParam(table, n, cols[n])), id]);
			await writeArrays(tx, table, id, data);
			await refreshDerived(tx, table, id);
			out.push((await getById(tx, resource, id))!);
		}
		return out;
	});
}

export async function deleteRows(db: Db, resource: string, search: URLSearchParams, sale: Sale | undefined): Promise<Row[]> {
	const table = tableFor('delete', resource, sale);
	return db.tx(async (tx) => {
		const ids = await matchingIds(tx, resource, search);
		const out: Row[] = [];
		for (const id of ids) {
			const row = await getById(tx, resource, id);
			// SQLite enforces the cascades with foreign_keys on; join rows without a key to the deleted row go by hand.
			if (table === 'contacts') await tx.run('delete from contact_tags where contact_id = ?', [id]);
			await tx.run(`delete from "${table}" where id = ?`, [id]);
			if (row) out.push(row);
		}
		return out;
	});
}
