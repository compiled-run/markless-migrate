// Summarizes check progress files (run from the repository root): node deploy/epic-stack/progress.mjs [dir] [-v] [--route=/x] [--dir=<run>]
// per route and role, ok or the failing dimensions and first failures.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const root = (process.argv[2]?.startsWith('-') ? undefined : process.argv[2]) ?? 'examples/epic-stack-markless/.migrate/check-progress';
const verbose = process.argv.includes('-v');
const filter = process.argv.find((a) => a.startsWith('--route='))?.slice(8);
const dirs = readdirSync(root).map((d) => join(root, d)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
const pick = process.argv.find((a) => a.startsWith('--dir='))?.slice(6);
// Each role of a route is a run of its own, in a folder of its own: with --route, the newest result of each role (of the
// last hour's folders, or of --dir).
const recent = dirs.length ? statSync(dirs[0]).mtimeMs - 3_600_000 : 0;
const read = (d) => readdirSync(d).map((f) => { try { return JSON.parse(readFileSync(join(d, f), 'utf8')); } catch { return undefined; } }).filter(Boolean);
const where = pick ? [join(root, pick)] : filter ? dirs.filter((d) => statSync(d).mtimeMs >= recent) : dirs.slice(0, 1);
const seen = new Set();
const rows = where.flatMap((d) => read(d)).filter(({ route, role }) => (!filter || route === filter) && !seen.has(`${route} ${role}`) && seen.add(`${route} ${role}`));
let ok = 0, red = 0;
for (const { route, role, result } of rows) {
	if (!result) { console.log(`?? ${route} [${role}]`); continue; }
	if (result.ok) { ok++; if (verbose) console.log(`ok ${route} [${role}]`); continue; }
	red++;
	const dims = Object.entries(result.dimensions ?? {}).filter(([, v]) => v === 'fail').map(([k]) => k);
	console.log(`RED ${route} [${role}] ${dims.join(',')}${result.notChecked ? ' NOT-CHECKED ' + JSON.stringify(result.notChecked).slice(0, 200) : ''}`);
	for (const f of (result.failures ?? []).slice(0, verbose ? 50 : 4)) console.log(`    ${f.dimension}/${f.check}: expected ${String(f.expected).slice(0, 160)} | actual ${String(f.actual).slice(0, 160)}`);
}
console.log(`${where.length === 1 ? where[0] : root}: ${ok} ok, ${red} red`);
