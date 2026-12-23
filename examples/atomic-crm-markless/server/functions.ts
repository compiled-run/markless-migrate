// The original's RPC and edge functions, as app code: global_search, merge_contacts, users (create and patch a sale),
// and the activity_log rows' attached records.
import type { Db, Param, Row } from './db.ts';
import { AuthError, endSessions, inviteUser, saleOfUser, setUserEmail, type Sale } from './auth.ts';
import { getById, likeSql, list, shapeRow } from './rest.ts';
import { RESOURCES } from './resources.ts';
import { textRank } from './rank.ts';
import { queryWords } from './search.ts';
import { categoriesOf, insertRows, prepareUpdate, rowsById, type Prepared } from './write.ts';

// ---------- activity_log ----------

const ACTIVITY_RESOURCE: Record<string, [string, string]> = {
	'company.created': ['companies', 'company'],
	'contact.created': ['contacts', 'contact'],
	'contactNote.created': ['contact_notes', 'contact_note'],
	'deal.created': ['deals', 'deal'],
	'dealNote.created': ['deal_notes', 'deal_note'],
};

/** activity_log rows with the record each one is about, as the original's view carries it (`to_jsonb(c.*)`). */
export async function activityLog(db: Db, search: URLSearchParams | string, count = false) {
	const params = new URLSearchParams(search);
	params.set('select', 'id,type,date,company_id,sales_id,ref_id');
	const page = await list(db, 'activity_log', params, { count });
	// One read per kind of record, not per row: D1 is asked over the network, and a request may ask it only so often.
	const wanted = new Map<string, number[]>();
	for (const row of page.rows) {
		const [resource] = ACTIVITY_RESOURCE[row.type as string]!;
		wanted.set(resource, [...(wanted.get(resource) ?? []), row.ref_id as number]);
	}
	const records = new Map<string, Row>();
	const read = async (resource: string, ids: number[]) => {
		for (const record of await rowsById(db, resource, ids)) records.set(`${resource}.${record.id}`, record);
	};
	if (db.together) await Promise.all([...wanted].map(([resource, ids]) => read(resource, ids)));
	else for (const [resource, ids] of wanted) await read(resource, ids);
	for (const row of page.rows) {
		const [resource, key] = ACTIVITY_RESOURCE[row.type as string]!;
		for (const k of Object.values(ACTIVITY_RESOURCE)) row[k[1]] = null;
		row[key] = records.get(`${resource}.${row.ref_id}`) ?? null;
		delete row.ref_id;
	}
	return page;
}

// ---------- global_search ----------

export interface SearchRow {
	resource: string;
	record_id: number;
	title: string;
	subtitle: string | null;
	contact_id: number | null;
	deal_id: number | null;
	date: string | null;
	content: string;
}

/** Ranking reads every match; of a word in more rows than this, the newest. */
const RANKED = 5000;

const join = (sep: string, ...parts: unknown[]) => parts.filter((p) => p !== null && p !== undefined && p !== '').join(sep);

/**
 * The original's global_search(): every word of the query must start a word of the row (prefix match, accents and
 * case ignored), at most `maxResults` (≤ 200) per resource. Companies, contacts and deals by the original's ts_rank
 * (server/rank.ts), then newest first; tasks and notes newest first.
 */
export async function globalSearch(db: Db, query: string, resources: readonly string[] | null, maxResults = 50): Promise<SearchRow[]> {
	const words = queryWords(query);
	const limit = Math.min(maxResults ?? 50, 200);
	if (!words.length || limit < 1) return [];
	const want = (r: string) => !resources || resources.includes(r);
	const match = (col: string) => words.map((w) => likeSql(db, col, `% ${w}%`).sql).join(' and ');
	const likes = words.map((w) => likeSql(db, '', `% ${w}%`).param);
	/** The ids of the best rows of a table, best first. */
	const best = async (table: string, date: string, and = ''): Promise<number[]> => {
		const found = await db.all<{ id: number; search_name: string; search_text: string; at: unknown }>(`select id, search_name, search_text, ${date} as at from ${table} where ${match('search_text')}${and} order by ${date} desc nulls last, id limit ${RANKED}`, likes);
		return found
			.map((row, i) => ({ id: Number(row.id), i, rank: textRank(row.search_name, row.search_text, words) }))
			.sort((x, y) => y.rank - x.rank || x.i - y.i)
			.slice(0, limit)
			.map((row) => row.id);
	};
	/** The rows of those ids, in their order. */
	const inOrder = async (sql: string, ids: number[]): Promise<Row[]> => {
		if (!ids.length) return [];
		const rows = new Map((await db.all<Row>(`${sql} in (${ids.join(',')})`)).map((row) => [Number(row.id), row]));
		return ids.map((id) => rows.get(id)!).filter(Boolean);
	};
	const out: SearchRow[] = [];
	const time = (v: unknown) => (v === null || v === undefined ? null : new Date(v as string).toISOString());
	if (want('companies')) {
		const rows = await inOrder('select c.* from companies c where c.id', await best('companies', 'created_at'));
		for (const c of rows) out.push({ resource: 'companies', record_id: Number(c.id), title: c.name as string, subtitle: (c.sector as string) ?? null, contact_id: null, deal_id: null, date: time(c.created_at), content: join(' · ', c.sector, c.description, c.website, c.phone_number, c.zipcode, c.city, c.state_abbr) });
	}
	if (want('contacts')) {
		const rows = await inOrder('select co.*, (select cc.name from companies cc where cc.id = co.company_id) as company_name from contacts co where co.id', await best('contacts', 'first_seen'));
		for (const c of rows) {
			const emails = JSON.parse((c.email_jsonb as string) ?? '[]') as { email: string }[];
			const phones = JSON.parse((c.phone_jsonb as string) ?? '[]') as { number: string }[];
			out.push({ resource: 'contacts', record_id: Number(c.id), title: join(' ', c.first_name, c.last_name), subtitle: (c.company_name as string) ?? null, contact_id: Number(c.id), deal_id: null, date: time(c.first_seen), content: join(' · ', c.title, c.background, emails.map((e) => e.email).join(' ') || null, phones.map((p) => p.number).join(' ') || null) });
		}
	}
	if (want('deals')) {
		const deals = await inOrder('select d.*, (select dc.name from companies dc where dc.id = d.company_id) as company_name from deals d where d.id', await best('deals', 'created_at', ' and archived_at is null'));
		const categories = await categoriesOf(db, deals.map((d) => Number(d.id)));
		for (const d of deals) {
			const cats = categories.get(Number(d.id)) ?? [];
			out.push({ resource: 'deals', record_id: Number(d.id), title: d.name as string, subtitle: (d.company_name as string) ?? null, contact_id: null, deal_id: Number(d.id), date: time(d.created_at), content: join(' · ', ...cats, d.description) });
		}
	}
	if (want('tasks')) {
		const rows = await db.all<Row>(`select t.*, (select tc.first_name || ' ' || tc.last_name from contacts tc where tc.id = t.contact_id) as who from tasks t where t.done_date is null and ${match('t.search_text')} order by t.created_at desc, t.id limit ${limit}`, likes);
		for (const t of rows) out.push({ resource: 'tasks', record_id: Number(t.id), title: String(t.text ?? '').slice(0, 200), subtitle: (t.who as string) ?? null, contact_id: Number(t.contact_id), deal_id: null, date: time(t.created_at), content: join(' · ', t.text, t.type) });
	}
	if (want('contact_notes')) {
		const rows = await db.all<Row>(`select n.*, (select nc.first_name || ' ' || nc.last_name from contacts nc where nc.id = n.contact_id) as who from contact_notes n where ${match('n.search_text')} order by n.date desc nulls last, n.id limit ${limit}`, likes);
		for (const n of rows) out.push({ resource: 'contact_notes', record_id: Number(n.id), title: String(n.text ?? '').slice(0, 200), subtitle: (n.who as string) ?? null, contact_id: Number(n.contact_id), deal_id: null, date: time(n.date), content: String(n.text ?? '') });
	}
	if (want('deal_notes')) {
		const rows = await db.all<Row>(`select n.*, (select nd.name from deals nd where nd.id = n.deal_id) as deal_name from deal_notes n where ${match('n.search_text')} order by n.date desc nulls last, n.id limit ${limit}`, likes);
		for (const n of rows) out.push({ resource: 'deal_notes', record_id: Number(n.id), title: String(n.text ?? '').slice(0, 200), subtitle: (n.deal_name as string) ?? null, contact_id: null, deal_id: Number(n.deal_id), date: time(n.date), content: String(n.text ?? '') });
	}
	return out;
}

// ---------- merge_contacts ----------

const uniqueBy = <T>(a: T[], b: T[], key: (t: T) => string) => {
	const map = new Map<string, T>();
	for (const x of a) if (key(x)) map.set(key(x), x);
	for (const x of b) if (key(x) && !map.has(key(x))) map.set(key(x), x);
	return [...map.values()];
};

/** The original's merge_contacts edge function: one transaction moving tasks, notes and deals to the winner. */
export async function mergeContacts(db: Db, loserId: number, winnerId: number, sale: Sale) {
	return db.tx(async (tx) => {
		const winner = await getById(tx, 'contacts', winnerId);
		const loser = await getById(tx, 'contacts', loserId);
		if (!winner || !loser) throw new AuthError(500, 'Failed to merge contacts: no result');
		const updates: Prepared[] = [];
		const deals = await tx.all<{ deal_id: number }>('select distinct deal_id from deal_contacts where contact_id = ?', [loserId]);
		for (const { deal_id } of deals) {
			const ids = (await tx.all<{ contact_id: number }>('select contact_id from deal_contacts where deal_id = ? order by position', [deal_id])).map((r) => Number(r.contact_id));
			const next = [...new Set(ids.filter((id) => id !== loserId).concat(winnerId))];
			updates.push(await prepareUpdate(tx, 'deals', new URLSearchParams({ id: `eq.${deal_id}` }), { contact_ids: next }, sale));
		}
		const w = winner as Record<string, any>;
		const l = loser as Record<string, any>;
		const avatar = w.avatar && w.avatar.src ? w.avatar : l.avatar;
		updates.push(await prepareUpdate(tx, 'contacts', new URLSearchParams({ id: `eq.${winnerId}` }), {
			avatar: avatar ?? null,
			gender: w.gender ?? l.gender,
			first_name: w.first_name ?? l.first_name,
			last_name: w.last_name ?? l.last_name,
			title: w.title ?? l.title,
			company_id: w.company_id ?? l.company_id,
			email_jsonb: uniqueBy(w.email_jsonb ?? [], l.email_jsonb ?? [], (e: { email: string }) => e.email),
			phone_jsonb: uniqueBy(w.phone_jsonb ?? [], l.phone_jsonb ?? [], (p: { number: string }) => p.number),
			linkedin_url: w.linkedin_url || l.linkedin_url,
			background: w.background ?? l.background,
			has_newsletter: w.has_newsletter ?? l.has_newsletter,
			first_seen: w.first_seen ?? l.first_seen,
			last_seen: w.last_seen && l.last_seen ? (w.last_seen > l.last_seen ? w.last_seen : l.last_seen) : (w.last_seen ?? l.last_seen),
			sales_id: w.sales_id ?? l.sales_id,
			tags: [...new Set([...(w.tags ?? []), ...(l.tags ?? [])])],
		}, sale));
		await tx.run('update tasks set contact_id = ? where contact_id = ?', [winnerId, loserId]);
		await tx.run('update contact_notes set contact_id = ? where contact_id = ?', [winnerId, loserId]);
		for (const update of updates) await update.write();
		await tx.run('delete from contact_tags where contact_id = ?', [loserId]);
		await tx.run('delete from contacts where id = ?', [loserId]);
		return { success: true, winnerId };
	});
}

// ---------- a note added ----------

/** A note and what the original's form then changes in its record, together: a contact was last seen at the note's date and has
 * its status, if one was chosen; a deal is updated. The original sends the two one after the other. */
export async function addNote(db: Db, resource: 'contact_notes' | 'deal_notes', note: Row, sale: Sale): Promise<Row> {
	return db.tx(async (tx) => {
		const [saved] = await insertRows(tx, resource, note, sale);
		const [records, id, fields] = resource === 'contact_notes' ? ['contacts', note.contact_id, { last_seen: note.date, ...(note.status ? { status: note.status } : {}) }] as const : ['deals', note.deal_id, {}] as const;
		await (await prepareUpdate(tx, records, new URLSearchParams({ id: `eq.${Number(id)}` }), fields, sale)).write();
		return saved!;
	});
}

// ---------- a deal moved on the board ----------

/**
 * DealListContent.tsx `updateDealStage`: the deals between a card's old place and its new one move up or down by one. The
 * original reads both columns in the browser and sends an update a deal; here it is one request, so that two moves in a row
 * cannot mix. `at` is the deal whose place it takes (none: after the last).
 */
export async function moveDeal(db: Db, dealId: number, toStage: string, at: number | null, sale: Sale): Promise<{ success: true }> {
	return db.tx(async (tx) => {
		// One move at a time: the next one counts from where this one leaves the cards. (SQLite takes its transactions one by one.)
		if (tx.dialect === 'postgres') await tx.exec('lock table deals in share row exclusive mode');
		const deal = await getById(tx, 'deals', dealId);
		if (!deal) throw new FunctionError(404, 'Deal not found');
		const column = async (stage: string) => (await list(tx, 'deals', new URLSearchParams({ select: 'id,index', stage: `eq.${stage}`, order: 'index.asc' }))).rows as { id: number; index: number }[];
		const from = Number(deal.index);
		const into = await column(toStage);
		const to = Number(into.find((one) => one.id === at)?.index ?? into.length + 1);
		const places = new Map<number, number>();
		if (deal.stage === toStage) {
			for (const { id, index } of into) {
				if (from > to && index >= to && index < from) places.set(id, index + 1);
				if (from <= to && index <= to && index > from) places.set(id, index - 1);
			}
		} else {
			for (const { id, index } of await column(String(deal.stage))) if (index > from) places.set(id, index - 1);
			for (const { id, index } of into) if (index >= to) places.set(id, index + 1);
		}
		const updates = [await prepareUpdate(tx, 'deals', new URLSearchParams({ id: `eq.${dealId}` }), { index: to, stage: toStage }, sale)];
		for (const [id, index] of places) if (id !== dealId) updates.push(await prepareUpdate(tx, 'deals', new URLSearchParams({ id: `eq.${id}` }), { index }, sale));
		for (const update of updates) await update.write();
		return { success: true };
	});
}

// ---------- users (sales) ----------

const EMAIL_PATTERN = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

async function emailTaken(db: Db, emails: string[], except?: number): Promise<string | undefined> {
	for (const email of emails) {
		const primary = await db.get('select id from sales where email = ?' + (except !== undefined ? ' and id <> ?' : ''), except !== undefined ? [email, except] : [email]);
		const secondary = await db.get('select sale_id from sale_emails where email = ?' + (except !== undefined ? ' and sale_id <> ?' : ''), except !== undefined ? [email, except] : [email]);
		if (primary || secondary) return email;
	}
	return undefined;
}

export class FunctionError extends Error {
	readonly status: number;
	readonly details: Record<string, unknown>;
	constructor(status: number, message: string, details: Record<string, unknown> = {}) {
		super(message);
		this.status = status;
		this.details = details;
	}
}

const saleRow = async (db: Db, id: number) => {
	const row = await getById(db, 'sales', id);
	return row as unknown as Sale;
};

export async function createSale(db: Db, origin: string, me: Sale, body: Record<string, any>) {
	if (!me.administrator) throw new FunctionError(401, 'Not Authorized');
	const email = String(body.email ?? '').trim().toLowerCase();
	const taken = await emailTaken(db, email ? [email] : []);
	if (taken) throw new FunctionError(409, `Email already used by another user: ${taken}`, { code: 'email_taken', email: taken });
	const sale = await inviteUser(db, origin, { email, password: body.password, first_name: body.first_name, last_name: body.last_name, disabled: Boolean(body.disabled), administrator: Boolean(body.administrator) });
	return saleRow(db, sale.id);
}

export async function patchSale(db: Db, me: Sale, body: Record<string, any>) {
	const id = await db.tx(async (tx) => {
		const target = await getById(tx, 'sales', Number(body.sales_id));
		if (!target) throw new FunctionError(404, 'Not Found');
		const sale = target as unknown as Sale;
		if (!me.administrator && me.id !== sale.id) throw new FunctionError(401, 'Not Authorized');
		const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined;
		if (email && email !== sale.email.toLowerCase()) {
			const taken = await emailTaken(tx, [email], sale.id);
			if (taken) throw new FunctionError(409, `Email already used by another user: ${taken}`, { code: 'email_taken', email: taken });
		}
		let secondary: string[] | undefined;
		if (body.secondary_emails !== undefined) {
			if (!Array.isArray(body.secondary_emails)) throw new FunctionError(400, 'secondary_emails must be an array', { code: 'invalid_secondary_emails_payload' });
			secondary = [...new Set(body.secondary_emails.filter((e: unknown): e is string => typeof e === 'string').map((e: string) => e.trim().toLowerCase()).filter(Boolean))] as string[];
			if (secondary.length > 10) throw new FunctionError(400, 'No more than 10 secondary emails are allowed', { code: 'too_many_secondary_emails' });
			const invalid = secondary.find((e) => !EMAIL_PATTERN.test(e));
			if (invalid) throw new FunctionError(400, `Invalid secondary email: ${invalid}`, { code: 'invalid_secondary_email', email: invalid });
			const taken = await emailTaken(tx, secondary, sale.id);
			if (taken) throw new FunctionError(409, `Secondary email already used by another user: ${taken}`, { code: 'secondary_email_taken', email: taken });
		}
		const primary = email ?? sale.email;
		if ((secondary ?? sale.secondary_emails ?? []).includes(primary)) throw new FunctionError(409, `Secondary email is already the main address: ${primary}`, { code: 'secondary_email_is_primary', email: primary });
		// GoTrue's user update, which handle_update_user copied into the sale: email and names.
		if (email) await setUserEmail(tx, sale.user_id, email);
		await tx.run('update sales set first_name = ?, last_name = ?, email = ? where id = ?', [body.first_name ?? 'Pending', body.last_name ?? 'Pending', primary, sale.id]);
		if (body.avatar) await tx.run('update sales set avatar = ? where id = ?', [typeof body.avatar === 'string' ? body.avatar : JSON.stringify(body.avatar), sale.id]);
		if (secondary) {
			await tx.run('delete from sale_emails where sale_id = ?', [sale.id]);
			for (const [position, e] of secondary.entries()) await tx.run('insert into sale_emails (sale_id, email, position) values (?, ?, ?)', [sale.id, e, position]);
		}
		if (me.administrator) {
			await tx.run('update sales set disabled = ?, administrator = ? where id = ?', [Boolean(body.disabled ?? false), Boolean(body.administrator), sale.id]);
			if (body.disabled) await endSessions(tx, sale.user_id);
		}
		return sale.id;
	});
	return saleRow(db, id);
}

export { saleOfUser, shapeRow, RESOURCES };
