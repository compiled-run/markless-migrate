// What a running or finished `check` has judged so far, from .migrate/check-progress (newest run directory):
// one line a route and role, red dimensions and the first failure.
//   node deploy/atomic-crm/tools/progress.mjs [run-dir]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const base = new URL('../../../examples/atomic-crm-markless/.migrate/check-progress/', import.meta.url).pathname;
const dir = process.argv[2] ?? join(base, readdirSync(base).sort((a, b) => statSync(join(base, b)).mtimeMs - statSync(join(base, a)).mtimeMs)[0]);
let green = 0;
for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
	const { result: r } = JSON.parse(readFileSync(join(dir, f), 'utf8'));
	if (r.ok) { green++; continue; }
	const red = Object.entries(r.dimensions).filter(([, v]) => v === 'fail').map(([k]) => k);
	const first = r.failures[0];
	console.log(`${r.role}\t${r.route}\t${red.join(',')}\t${first ? `${first.check}: ${String(first.actual).slice(0, 120)}` : ''}`);
}
console.log(`${green} green in ${dir}`);
