// Summarizes check progress files (run from the repository root): node deploy/epic-stack/progress.mjs [dir] [-v] [--route=/x] [--dir=<run>]
// per route and role, ok or the failing dimensions and first failures.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const root = (process.argv[2]?.startsWith('-') ? undefined : process.argv[2]) ?? 'examples/epic-stack-markless/.migrate/check-progress';
const verbose = process.argv.includes('-v');
const filter = process.argv.find((a) => a.startsWith('--route='))?.slice(8);
const dirs = readdirSync(root).map((d) => join(root, d)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
const pick = process.argv.find((a) => a.startsWith('--dir='))?.slice(6);
// With --route, the newest run that holds that route (each run of its own routes has a folder of its own).
const holds = (d) => readdirSync(d).some((f) => { try { return JSON.parse(readFileSync(join(d, f), 'utf8')).route === filter; } catch { return false; } });
const dir = pick ? join(root, pick) : (filter && dirs.find(holds)) || dirs[0];
let ok = 0, red = 0;
for (const file of readdirSync(dir)) {
	const { route, role, result } = JSON.parse(readFileSync(join(dir, file), 'utf8'));
	if (filter && route !== filter) continue;
	if (!result) { console.log(`?? ${route} [${role}]`); continue; }
	if (result.ok) { ok++; if (verbose) console.log(`ok ${route} [${role}]`); continue; }
	red++;
	const dims = Object.entries(result.dimensions ?? {}).filter(([, v]) => v === 'fail').map(([k]) => k);
	console.log(`RED ${route} [${role}] ${dims.join(',')}${result.notChecked ? ' NOT-CHECKED ' + JSON.stringify(result.notChecked).slice(0, 200) : ''}`);
	for (const f of (result.failures ?? []).slice(0, verbose ? 50 : 4)) console.log(`    ${f.dimension}/${f.check}: expected ${String(f.expected).slice(0, 160)} | actual ${String(f.actual).slice(0, 160)}`);
}
console.log(`${dir}: ${ok} ok, ${red} red`);
