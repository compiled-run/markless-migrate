// Compares lib/csv.ts with jsonexport itself on the rows of a running port's four exported lists and on edge cases.
//   node scripts/csv-check.mjs <origin> <email> <password>
import jsonExport from 'jsonexport';
import { toCsv } from '../lib/csv.ts';

const [origin, email, password] = process.argv.slice(2);
const sets = { edge: [{ a: 1, b: 'x,"y"\nz', c: null, d: { e: true, f: undefined, g: { h: 0 } }, i: [1, 2], j: [], k: {} }, { l: 'late', a: '' }, { i: ['a,b', null, 'c'] }] };
const signedIn = await fetch(`${origin}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ email, password }) });
const cookie = signedIn.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
for (const list of ['contacts_summary', 'companies_summary', 'deals', 'sales']) sets[list] = await (await fetch(`${origin}/api/rest/${list}?offset=0&limit=1000`, { headers: { cookie } })).json();
// The contacts exporter turns these two into text first (lib/export.ts).
sets.contacts_summary = sets.contacts_summary.map((c) => ({ ...c, email_jsonb: JSON.stringify(c.email_jsonb), phone_jsonb: JSON.stringify(c.phone_jsonb) }));
let bad = 0;
for (const [name, rows] of Object.entries(sets)) {
	if (!Array.isArray(rows)) { console.log(`${name}: no rows (${JSON.stringify(rows)})`); bad++; continue; }
	const theirs = await jsonExport(rows);
	const ours = toCsv(rows);
	const same = theirs === ours;
	if (!same) { bad++; const i = [...ours].findIndex((c, n) => c !== theirs[n]); console.log(JSON.stringify([theirs.slice(i - 60, i + 60), ours.slice(i - 60, i + 60)])); }
	console.log(`${name}: ${rows.length} rows, ${same ? 'the same bytes' : 'DIFFERENT'}`);
}
process.exit(bad ? 1 : 0);
