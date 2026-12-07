// The pipeline's check selection, run in the port's folder: `check-select.ts <targets.json> <old> <new> <reuse dir>
// <closures.json> <out dir> [<routes file>]` (with a routes file, only the targets among the converted routes) keys every route as `check --reuse` does (src/check/ship-key.ts) and writes <out>/targets.json,
// the targets with only the routes to check, and <out>/check-reused/report.json, the results the rest reuse. One runner
// does this over plain requests, so check's shards start only for routes whose shipped HTML or code changed.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { optionsKey } from '../src/check/check-args.ts';
import { AUDIT_SHARE, auditPick } from '../src/check/reuse-audit.ts';
import { readClosures, selectReusable, shipVersions } from '../src/check/ship-key.ts';

interface Targets {
	readonly routes: string[];
	readonly endpoints?: string[];
	readonly redirects?: string[];
	readonly unchecked?: unknown[];
}

const [targetsFile, oldOrigin, newOrigin, reuseDir, closuresFile, out, routesFile] = process.argv.slice(2);
if (!targetsFile || !oldOrigin || !newOrigin || !reuseDir || !out) {
	console.error('usage: check-select.ts <targets.json> <old origin> <new origin> <reuse dir> <closures.json> <out dir>');
	process.exit(2);
}
const all = JSON.parse(await readFile(targetsFile, 'utf8')) as Targets;
const converted = routesFile ? new Set((await readFile(routesFile, 'utf8')).split('\n').map((s) => s.trim()).filter(Boolean)) : undefined;
const targets: Targets = converted ? { ...all, routes: all.routes.filter((r) => converted.has(r)) } : all;
// The flags check will run with (CHECK_ARGS, as check.yml composes them), so a route checked with other options is checked again.
const checkArgs = ['--old', oldOrigin, '--new', newOrigin, ...(process.env.CHECK_ARGS ?? '').split(/\s+/).filter(Boolean)];
const shipped = await shipVersions(process.cwd());
const versions = shipped && { ...shipped, options: optionsKey(checkArgs) };
const closures = closuresFile ? await readFile(closuresFile, 'utf8').then(readClosures, () => undefined) : undefined;
const selection = versions && closures ? await selectReusable({ routes: targets.routes, newOrigin, oldOrigin, closures, versions, dir: resolve(reuseDir) }) : undefined;
// The reuse audit's share of the reused routes goes to check's shards, named in the targets, so each is checked in full
// there and compared with its kept result (src/check/reuse-audit.ts); the seed is this run's, printed.
const seed = process.env.GITHUB_RUN_ID ?? randomUUID().slice(0, 8);
const audit = auditPick((selection?.reused ?? []).map((r) => r.route), AUDIT_SHARE, seed);
const check = [...(selection?.check ?? targets.routes), ...audit];
const reused = (selection?.reused ?? []).filter((r) => !audit.includes(r.route));
await mkdir(join(out, 'check-reused'), { recursive: true });
// Named even when empty: the shards then pick no whole route of their own, the selection having picked the run's.
await writeFile(join(out, 'targets.json'), `${JSON.stringify({ ...targets, routes: check, ...(selection ? { audit } : {}) })}\n`);
await writeFile(join(out, 'check-reused', 'report.json'), `${JSON.stringify({ ok: reused.every((r) => r.ok), routes: reused })}\n`);
const why = !versions ? 'the port names no Markless packages' : !closures ? `no closures at ${closuresFile || '(none found)'}` : '';
const reasons = new Map<string, number>();
for (const reason of selection?.unkeyed.values() ?? []) reasons.set(reason.replace(/^\S+ /, ''), (reasons.get(reason.replace(/^\S+ /, '')) ?? 0) + 1);
console.error([...reasons].map(([why, n]) => `no reuse key: ${n} ${why}`).join('\n'));
console.log(JSON.stringify({ routes: targets.routes.length, reused: reused.length, check: check.length, audit: audit.length, auditSeed: seed, resumed: selection?.resumed.size ?? 0, other: (targets.endpoints?.length ?? 0) + (targets.redirects?.length ?? 0), unkeyed: selection?.unkeyed.size ?? targets.routes.length, ...(why ? { why } : {}) }));
