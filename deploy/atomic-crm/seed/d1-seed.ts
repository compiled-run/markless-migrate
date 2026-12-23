// The port's seed as one SQL script for D1 (and any SQLite), made from the original's demo generator alone: no Supabase, no
// copy of a database, so nothing but made-up rows can be in it. Tables are dropped and made again from the port's schema.
//   node deploy/atomic-crm/seed/d1-seed.ts <generated.json> <out.sql>
// The rows are the ones load-old.mjs gives the original and scripts/load-seed.ts copies from there: ids one above the
// generator's, addresses in lower case, the search columns filled. Every user's password is SEED_PASSWORD (common.mjs).
import { readFileSync, writeFileSync } from 'node:fs';
import { D1_VERSION_DDL } from '../../../examples/atomic-crm-markless/server/db-d1.ts';
import { pbkdf2Hash } from '../../../examples/atomic-crm-markless/server/password.ts';
import { ddl, TABLES, type TableName } from '../../../examples/atomic-crm-markless/server/schema.ts';
import { companySearch, contactSearch, dealSearch, noteSearch, taskSearch } from '../../../examples/atomic-crm-markless/server/search.ts';
import { SEED_PASSWORD, userUuid } from './common.mjs';

const [, , from, to] = process.argv;
if (!from || !to) throw new Error('usage: d1-seed.ts <generated.json> <out.sql>');
const db = JSON.parse(readFileSync(from, 'utf8'));
type Row = Record<string, any>;

/** Under D1's 100,000 bytes a statement. */
const STATEMENT_BYTES = 60_000;
const literal = (v: unknown): string => {
	if (v === null || v === undefined) return 'null';
	if (typeof v === 'number') return String(v);
	if (typeof v === 'boolean') return v ? '1' : '0';
	// A line break would split the statement for a reader that goes by lines.
	const text = `'${String(v).replaceAll("'", "''")}'`;
	return /[\r\n]/.test(text) ? `replace(replace(${text.replaceAll('\r', '\\r').replaceAll('\n', '\\n')}, '\\n', char(10)), '\\r', char(13))` : text;
};
const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v));
const time = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
const next = (v: number | null | undefined) => (v === null || v === undefined ? null : v + 1);

const out: string[] = [];
function insert(table: TableName, rows: Row[]) {
	if (!rows.length) return;
	const names = Object.keys(rows[0]!);
	const head = `insert into "${table}" (${names.map((n) => `"${n}"`).join(', ')}) values `;
	let values: string[] = [];
	let bytes = 0;
	const flush = () => {
		if (values.length) out.push(`${head}${values.join(', ')};`);
		[values, bytes] = [[], 0];
	};
	for (const row of rows) {
		const text = `(${names.map((n) => literal(row[n])).join(', ')})`;
		if (bytes + Buffer.byteLength(text) > STATEMENT_BYTES) flush();
		values.push(text);
		bytes += Buffer.byteLength(text) + 2;
	}
	flush();
}

const made = ddl('sqlite').replace(/\n(?=\t|\))/g, ' ').split('\n');
// Who is signed in stays so, as a deploy puts the data back under open tabs (the users' ids are the same each time). Set aside
// first: dropping the users empties the sessions with them. The table may not be there yet.
out.push('drop table if exists sessions_kept;', made.find((line) => line.includes('exists "sessions"'))!, 'create table sessions_kept as select id, user_id, created_at, expires_at from sessions;');
for (const table of Object.keys(TABLES).reverse()) out.push(`drop table if exists "${table}";`);
out.push('drop table if exists d1_version;');
out.push(...made, ...D1_VERSION_DDL.split('\n'));

const hash = await pbkdf2Hash(SEED_PASSWORD);
insert('users', db.sales.map((s: Row) => ({ id: userUuid(s.id + 1), email: s.email.toLowerCase(), password_hash: hash, created_at: time(db.now) })));
out.push('insert into sessions (id, user_id, created_at, expires_at) select id, user_id, created_at, expires_at from sessions_kept where user_id in (select id from users);', 'drop table sessions_kept;');
insert('sales', db.sales.map((s: Row) => ({ id: s.id + 1, first_name: s.first_name, last_name: s.last_name, email: s.email.toLowerCase(), administrator: s.administrator, user_id: userUuid(s.id + 1), avatar: json(s.avatar), disabled: s.disabled })));
insert('sale_emails', db.sales.flatMap((s: Row) => (s.secondary_emails ?? []).map((email: string, position: number) => ({ sale_id: s.id + 1, email: email.toLowerCase(), position }))));
insert('tags', db.tags.map((t: Row) => ({ id: t.id + 1, name: t.name, color: t.color })));
insert('companies', db.companies.map((c: Row) => ({
	id: c.id + 1, created_at: time(c.created_at), name: c.name, sector: c.sector, size: c.size, linkedin_url: c.linkedin_url, website: c.website, phone_number: c.phone_number, address: c.address, zipcode: c.zipcode, city: c.city,
	state_abbr: c.state_abbr, sales_id: next(c.sales_id), context_links: json(c.context_links ?? []), country: c.country, description: c.description, revenue: c.revenue, tax_identifier: c.tax_identifier, logo: json(c.logo), ...companySearch(c),
})));
insert('contacts', db.contacts.map((raw: Row) => {
	const c: Row = { ...raw, email_jsonb: raw.email_jsonb.map((e: Row) => ({ ...e, email: e.email.toLowerCase() })) };
	return {
		id: c.id + 1, first_name: c.first_name, last_name: c.last_name, gender: c.gender, title: c.title, background: c.background, avatar: json(c.avatar), first_seen: time(c.first_seen), last_seen: time(c.last_seen), has_newsletter: c.has_newsletter,
		status: c.status, company_id: next(c.company_id), sales_id: next(c.sales_id), linkedin_url: c.linkedin_url, email_jsonb: json(c.email_jsonb), phone_jsonb: json(c.phone_jsonb), ...contactSearch(c),
	};
}));
insert('contact_tags', db.contacts.flatMap((c: Row) => c.tags.map((tag: number, position: number) => ({ contact_id: c.id + 1, tag_id: tag + 1, position }))));
insert('contact_notes', db.contact_notes.map((n: Row) => ({ id: n.id + 1, contact_id: next(n.contact_id), text: n.text, date: time(n.date), sales_id: next(n.sales_id), status: n.status, attachments: '[]', ...noteSearch({ text: n.text }) })));
insert('deals', db.deals.map((d: Row) => ({
	id: d.id + 1, name: d.name, company_id: next(d.company_id), stage: d.stage, description: d.description, amount: d.amount, created_at: time(d.created_at), updated_at: time(d.updated_at), archived_at: null,
	expected_closing_date: String(d.expected_closing_date).slice(0, 10), sales_id: next(d.sales_id), index: d.index, ...dealSearch(d, d.categories),
})));
insert('deal_contacts', db.deals.flatMap((d: Row) => d.contact_ids.map((contact: number, position: number) => ({ deal_id: d.id + 1, contact_id: contact + 1, position }))));
insert('deal_categories', db.deals.flatMap((d: Row) => d.categories.map((category: string, position: number) => ({ deal_id: d.id + 1, category, position }))));
insert('deal_notes', db.deal_notes.map((n: Row) => ({ id: n.id + 1, deal_id: next(n.deal_id), type: n.type ?? null, text: n.text, date: time(n.date), sales_id: next(n.sales_id), attachments: '[]', ...noteSearch({ text: n.text }) })));
insert('tasks', db.tasks.map((t: Row) => ({ id: t.id + 1, contact_id: next(t.contact_id), type: t.type, text: t.text, due_date: time(t.due_date), done_date: time(t.done_date), sales_id: next(t.sales_id), created_at: time(t.created_at), ...taskSearch(t) })));
insert('configuration', [{ id: 1, config: json(db.configuration[0].config) }]);
// favicons_excluded_domains stays empty, as the original's migrations and generator leave it.
writeFileSync(to, `${out.join('\n')}\n`);
console.log(`${to}: ${out.length} statements, ${db.sales.length} users, ${db.companies.length} companies, ${db.contacts.length} contacts, ${db.deals.length} deals`);
