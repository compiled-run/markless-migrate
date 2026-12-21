// Compares the port's translator with the original's PostgREST, query by query, on both of the port's databases:
// the same rows in the same order, the same total, the same values. Run against freshly restored seeds:
//   node scripts/compare-rest.ts
import { openDb } from '../server/db.ts';
import { list } from '../server/rest.ts';

const OLD = 'http://127.0.0.1:54321';
const KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const token = ((await (await fetch(`${OLD}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' }) })).json()) as { access_token: string }).access_token;

const QUERIES: [string, string][] = [
	['contacts_summary', 'offset=0&limit=25&order=last_seen.desc.nullslast'],
	['contacts_summary', 'offset=25&limit=25&order=last_seen.desc.nullslast&status=eq.hot'],
	['contacts_summary', 'offset=0&limit=25&order=last_name.asc&tags=cs.{2}'],
	['contacts_summary', 'offset=0&limit=25&order=first_name.asc&or=(first_name.ilike.*an*,last_name.ilike.*an*,company_name.ilike.*an*,title.ilike.*an*,email_fts.ilike.*an*,phone_fts.ilike.*an*,background.ilike.*an*)'],
	['contacts_summary', 'offset=0&limit=25&order=last_seen.desc.nullslast&nb_tasks=gt.0&sales_id=eq.1'],
	['contacts_summary', 'offset=0&limit=25&order=last_seen.desc.nullslast&last_seen=gte.2026-12-01T00:00:00.000Z&last_seen=lte.2026-12-18T00:00:00.000Z'],
	['companies_summary', 'offset=0&limit=25&order=name.asc'],
	['companies_summary', 'offset=25&limit=25&order=name.asc&size=eq.50&sector=eq.Technology'],
	['companies_summary', 'offset=0&limit=25&order=nb_contacts.desc.nullslast'],
	['deals', 'offset=0&limit=100&order=index.desc.nullslast&archived_at=is.null'],
	['deals', 'offset=0&limit=100&order=index.asc&archived_at=is.null&categories=ov.{copywriting,print}'],
	['contact_notes', 'offset=0&limit=25&order=date.desc.nullslast&contact_id=eq.320'],
	['tasks', 'offset=0&limit=100&order=due_date.asc&done_date=is.null&sales_id=eq.1'],
	['activity_log', 'offset=0&limit=10&order=date.desc.nullslast'],
	['sales', 'offset=0&limit=25&order=first_name.asc'],
	['contacts_summary', 'id=in.(320,12,5)'],
];

const dbs = { postgres: openDb(process.env.PG_URL ?? 'postgres://postgres@localhost:55437/atomic_crm'), sqlite: openDb(process.env.SQLITE_URL ?? 'file:data/atomic-crm.db') };
const IGNORE = new Set(['company', 'contact', 'deal', 'contact_note', 'deal_note', 'ref_id']);
const norm = (row: Record<string, unknown>) => {
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(row).sort(([a], [b]) => (a < b ? -1 : 1))) {
		if (IGNORE.has(k)) continue;
		out[k] = typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v).toISOString() : v;
	}
	return out;
};
let failed = 0;
for (const [resource, query] of QUERIES) {
	const res = await fetch(`${OLD}/rest/v1/${resource}?select=*&${query}`, { headers: { apikey: KEY, authorization: `Bearer ${token}`, prefer: 'count=exact' } });
	const body = await res.json();
	if (!Array.isArray(body)) {
		console.log(`OLD ERROR ${resource}?${query}: ${JSON.stringify(body)}`);
		failed++;
		continue;
	}
	const old = (body as Record<string, unknown>[]).map(norm);
	const oldTotal = Number(res.headers.get('content-range')?.split('/')[1]);
	for (const [name, db] of Object.entries(dbs)) {
		const got = await list(db, resource, `select=*&${query}`, { count: true });
		const rows = got.rows.map(norm);
		const sameOrder = JSON.stringify(old.map((r) => r.id)) === JSON.stringify(rows.map((r) => r.id));
		const firstDiff = old.findIndex((r, i) => JSON.stringify(r) !== JSON.stringify(rows[i]));
		const ok = sameOrder && firstDiff < 0 && oldTotal === got.total;
		if (!ok) failed++;
		console.log(`${ok ? 'ok  ' : 'DIFF'} ${name.padEnd(8)} ${resource}?${query.slice(0, 90)} total ${oldTotal}/${got.total}${sameOrder ? '' : ` order old ${old.slice(0, 6).map((r) => r.id)} new ${rows.slice(0, 6).map((r) => r.id)}`}`);
		if (firstDiff >= 0 && sameOrder) {
			const a = old[firstDiff]!;
			const b = rows[firstDiff]!;
			for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) console.log(`       ${k}: old ${JSON.stringify(a[k])?.slice(0, 80)} new ${JSON.stringify(b[k])?.slice(0, 80)}`);
		}
	}
}
for (const db of Object.values(dbs)) await db.close();
process.exit(failed ? 1 : 0);
