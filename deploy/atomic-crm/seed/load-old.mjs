// Loads the generated demo rows (seed/generate.ts output, a JSON file) into the original's local Supabase:
// users through GoTrue's admin API (the trigger on auth.users makes their sales rows, the first one admin), every
// other row with SQL as supabase_admin with triggers off (no Gravatar or favicon lookups from inside Postgres).
// Ids are the generator's plus one (the generator counts from 0; ra-core treats id 0 as "no record" in places).
// Usage: node load-old.mjs <generated.json>   (env: SUPABASE_URL, SUPABASE_SECRET_KEY, PGURL_ADMIN)
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { SEED_PASSWORD, userUuid } from "./common.mjs";

const db = JSON.parse(readFileSync(process.argv[2], "utf8"));
const API = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const KEY = process.env.SUPABASE_SECRET_KEY;
const PGURL = process.env.PGURL_ADMIN ?? "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres";
if (!KEY) throw new Error("SUPABASE_SECRET_KEY is not set (seed.sh reads it from `supabase status`)");

const psql = (sql) => execFileSync("psql", [PGURL, "-v", "ON_ERROR_STOP=1", "-q", "-X", "-tA"], { input: sql, encoding: "utf8" });

if (psql("select count(*) from public.sales;").match(/\d+/)?.[0] !== "0") {
	// psql -q still prints the result; the first number is the count.
	throw new Error("public.sales is not empty: run `npx supabase db reset` first");
}

// Users, in generator order, so the identity column gives sale id = generator id + 1 and the first (Jane Doe) is admin.
for (const sale of db.sales) {
	const id = userUuid(sale.id + 1);
	if (sale.id > 0) psql(`insert into public.user_invitations (user_id) values ('${id}');`);
	const res = await fetch(`${API}/auth/v1/admin/users`, {
		method: "POST",
		headers: { apikey: KEY, authorization: `Bearer ${KEY}`, "content-type": "application/json" },
		body: JSON.stringify({
			id,
			email: sale.email.toLowerCase(),
			password: SEED_PASSWORD,
			email_confirm: true,
			user_metadata: { first_name: sale.first_name, last_name: sale.last_name },
		}),
	});
	if (!res.ok) throw new Error(`create user ${sale.email}: ${res.status} ${await res.text()}`);
}

const q = (v) => {
	if (v === null || v === undefined) return "null";
	if (typeof v === "number") return String(v);
	if (typeof v === "boolean") return v ? "true" : "false";
	return `'${String(v).replaceAll("'", "''")}'`;
};
const json = (v) => (v === undefined || v === null ? "null" : `${q(JSON.stringify(v))}::jsonb`);
const idArray = (ids) => `array[${ids.map((i) => i + 1).join(",")}]::bigint[]`;
const textArray = (vals) => `array[${vals.map(q).join(",")}]::text[]`;
const plus1 = (v) => (v === null || v === undefined ? "null" : String(v + 1));

const lines = ["begin;", "set session_replication_role = replica;"];
for (const s of db.sales) {
	const id = s.id + 1;
	lines.push(
		`update public.sales set administrator = ${q(s.administrator)}, disabled = ${q(s.disabled)}, avatar = ${json(s.avatar)}, secondary_emails = ${json(s.secondary_emails ?? [])} where id = ${id} and user_id = '${userUuid(id)}';`,
	);
}
for (const t of db.tags) lines.push(`insert into public.tags (id, name, color) values (${t.id + 1}, ${q(t.name)}, ${q(t.color)});`);
for (const c of db.companies) {
	lines.push(
		`insert into public.companies (id, created_at, name, sector, size, linkedin_url, website, phone_number, address, zipcode, city, state_abbr, sales_id, context_links, country, description, revenue, tax_identifier, logo) values (${c.id + 1}, ${q(c.created_at)}, ${q(c.name)}, ${q(c.sector)}, ${q(c.size)}, ${q(c.linkedin_url)}, ${q(c.website)}, ${q(c.phone_number)}, ${q(c.address)}, ${q(c.zipcode)}, ${q(c.city)}, ${q(c.state_abbr)}, ${plus1(c.sales_id)}, ${q(JSON.stringify(c.context_links ?? []))}::json, ${q(c.country)}, ${q(c.description)}, ${q(c.revenue)}, ${q(c.tax_identifier)}, ${json(c.logo)});`,
	);
}
for (const c of db.contacts) {
	lines.push(
		`insert into public.contacts (id, first_name, last_name, gender, title, background, avatar, first_seen, last_seen, has_newsletter, status, tags, company_id, sales_id, linkedin_url, email_jsonb, phone_jsonb) values (${c.id + 1}, ${q(c.first_name)}, ${q(c.last_name)}, ${q(c.gender)}, ${q(c.title)}, ${q(c.background)}, ${json(c.avatar)}, ${q(c.first_seen)}, ${q(c.last_seen)}, ${q(c.has_newsletter)}, ${q(c.status)}, ${idArray(c.tags)}, ${plus1(c.company_id)}, ${plus1(c.sales_id)}, ${q(c.linkedin_url)}, ${json(c.email_jsonb.map((e) => ({ ...e, email: e.email.toLowerCase() })))}, ${json(c.phone_jsonb)});`,
	);
}
for (const n of db.contact_notes) {
	lines.push(
		`insert into public.contact_notes (id, contact_id, text, date, sales_id, status, attachments) values (${n.id + 1}, ${plus1(n.contact_id)}, ${q(n.text)}, ${q(n.date)}, ${plus1(n.sales_id)}, ${q(n.status)}, '{}');`,
	);
}
for (const d of db.deals) {
	lines.push(
		`insert into public.deals (id, name, company_id, contact_ids, categories, stage, description, amount, created_at, updated_at, archived_at, expected_closing_date, sales_id, index) values (${d.id + 1}, ${q(d.name)}, ${plus1(d.company_id)}, ${idArray(d.contact_ids)}, ${textArray(d.categories)}, ${q(d.stage)}, ${q(d.description)}, ${q(d.amount)}, ${q(d.created_at)}, ${q(d.updated_at)}, null, ${q(d.expected_closing_date)}, ${plus1(d.sales_id)}, ${q(d.index)});`,
	);
}
for (const n of db.deal_notes) {
	lines.push(
		`insert into public.deal_notes (id, deal_id, type, text, date, sales_id, attachments) values (${n.id + 1}, ${plus1(n.deal_id)}, ${q(n.type ?? null)}, ${q(n.text)}, ${q(n.date)}, ${plus1(n.sales_id)}, '{}');`,
	);
}
for (const t of db.tasks) {
	lines.push(
		`insert into public.tasks (id, contact_id, type, text, due_date, done_date, sales_id, created_at) values (${t.id + 1}, ${plus1(t.contact_id)}, ${q(t.type)}, ${q(t.text)}, ${q(t.due_date)}, ${q(t.done_date ?? null)}, ${plus1(t.sales_id)}, ${q(t.created_at)});`,
	);
}
lines.push(`update public.configuration set config = ${json(db.configuration[0].config)} where id = 1;`);
lines.push("set session_replication_role = origin;");
// Identity sequences continue after the seeded ids.
for (const table of ["tags", "companies", "contacts", "contact_notes", "deals", "deal_notes", "tasks", "sales"]) {
	lines.push(`select setval(pg_get_serial_sequence('public.${table}', 'id'), (select max(id) from public.${table}));`);
}
lines.push("commit;");
psql(lines.join("\n"));
console.log(psql("select (select count(*) from public.sales) sales, (select count(*) from public.contacts) contacts, (select count(*) from public.contact_notes) notes, (select count(*) from public.deals) deals, (select count(*) from public.tasks) tasks;"));
