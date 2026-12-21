// Copies the frozen seed from the original's database into the port's (Postgres or SQLite), row for row:
//   SOURCE_URL=postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres DATABASE_URL=<target> node scripts/load-seed.ts
// The source is the original's Supabase Postgres right after the seed dump was restored into it
// (deploy/atomic-crm/local.sh seed-port). The target's tables are dropped and made again from server/schema.ts.
// Arrays become join tables, JSON columns JSON text, and the app's derived search columns are filled.
import pg from 'pg';
import { openDb, type Db, type Param } from '../server/db.ts';
import { ddl, TABLES } from '../server/schema.ts';
import { companySearch, contactSearch, dealSearch, noteSearch, taskSearch } from '../server/search.ts';

const source = new pg.Client({ connectionString: process.env.SOURCE_URL ?? 'postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres' });
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1184, (v) => new Date(v).toISOString());
pg.types.setTypeParser(1082, (v) => v);
const target: Db = openDb(process.env.DATABASE_URL ?? 'file:data/atomic-crm.db');

const rows = async (sql: string) => (await source.query(sql)).rows as Record<string, any>[];
const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v));

async function insert(db: Db, table: keyof typeof TABLES, row: Record<string, unknown>) {
	const names = Object.keys(row);
	const values = names.map((n) => {
		const v = row[n];
		return (v === undefined ? null : v) as Param;
	});
	await db.run(`insert into "${table}" (${names.map((n) => `"${n}"`).join(', ')}) values (${names.map(() => '?').join(', ')})`, values);
}

await source.connect();
await target.tx(async (db) => {
	for (const table of Object.keys(TABLES).reverse()) await db.exec(`drop table if exists "${table}"${db.dialect === 'postgres' ? ' cascade' : ''};`);
	await db.exec(ddl(db.dialect));

	for (const u of await rows('select id, email, encrypted_password, created_at, last_sign_in_at from auth.users order by created_at, id'))
		await insert(db, 'users', { id: u.id, email: u.email, password_hash: u.encrypted_password, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at });
	for (const s of await rows('select * from public.sales order by id')) {
		await insert(db, 'sales', { id: s.id, first_name: s.first_name, last_name: s.last_name, email: String(s.email).toLowerCase(), administrator: s.administrator, user_id: s.user_id, avatar: json(s.avatar), disabled: s.disabled });
		for (const [position, email] of (s.secondary_emails as string[]).entries()) await insert(db, 'sale_emails', { sale_id: s.id, email: String(email).toLowerCase(), position });
	}
	for (const t of await rows('select * from public.tags order by id')) await insert(db, 'tags', { id: t.id, name: t.name, color: t.color });
	for (const c of await rows('select * from public.companies order by id')) {
		const { fts: _fts, ...rest } = c;
		await insert(db, 'companies', { ...rest, context_links: json(c.context_links), logo: json(c.logo), ...companySearch(c) });
	}
	for (const c of await rows('select * from public.contacts order by id')) {
		const { fts: _fts, tags, ...rest } = c;
		await insert(db, 'contacts', { ...rest, avatar: json(c.avatar), email_jsonb: json(c.email_jsonb), phone_jsonb: json(c.phone_jsonb), ...contactSearch(c) });
		for (const [position, tag] of ((tags as number[] | null) ?? []).entries()) await insert(db, 'contact_tags', { contact_id: c.id, tag_id: tag, position });
	}
	for (const n of await rows('select * from public.contact_notes order by id')) {
		const { fts: _fts, ...rest } = n;
		await insert(db, 'contact_notes', { ...rest, attachments: json(n.attachments ?? []), ...noteSearch(n) });
	}
	for (const d of await rows('select * from public.deals order by id')) {
		const { fts: _fts, contact_ids, categories, ...rest } = d;
		await insert(db, 'deals', { ...rest, ...dealSearch(d, categories ?? []) });
		for (const [position, contact] of ((contact_ids as number[] | null) ?? []).entries()) await insert(db, 'deal_contacts', { deal_id: d.id, contact_id: contact, position });
		for (const [position, category] of ((categories as string[] | null) ?? []).entries()) await insert(db, 'deal_categories', { deal_id: d.id, category, position });
	}
	for (const n of await rows('select * from public.deal_notes order by id')) {
		const { fts: _fts, ...rest } = n;
		await insert(db, 'deal_notes', { ...rest, attachments: json(n.attachments ?? []), ...noteSearch(n) });
	}
	for (const t of await rows('select * from public.tasks order by id')) {
		const { fts: _fts, ...rest } = t;
		await insert(db, 'tasks', { ...rest, ...taskSearch(t) });
	}
	for (const c of await rows('select * from public.configuration')) await insert(db, 'configuration', { id: c.id, config: json(c.config) });
	for (const f of await rows('select * from public.favicons_excluded_domains order by id')) await insert(db, 'favicons_excluded_domains', { id: f.id, domain: f.domain });
	if (db.dialect === 'postgres') {
		for (const [table, columns] of Object.entries(TABLES)) {
			if ((columns as Record<string, { type: string }>).id?.type !== 'id') continue;
			await db.exec(`select setval(pg_get_serial_sequence('"${table}"', 'id'), coalesce((select max(id) from "${table}"), 0) + 1, false);`);
		}
	}
});
const counts = await target.all<{ t: string; n: number }>(['sales', 'companies', 'contacts', 'contact_notes', 'deals', 'deal_notes', 'tasks', 'contact_tags', 'deal_contacts'].map((t) => `select '${t}' as t, count(*) as n from "${t}"`).join(' union all '));
console.log(counts.map((c) => `${c.t} ${c.n}`).join(', '));
await source.end();
await target.close();
