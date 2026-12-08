// `check-routes.ts <targets.json> <out.json> [<route>...]`: the targets a check run deals into shards. With no routes, every
// target; with routes, those of them, each kept in the list it is in (routes, endpoints or redirects), so a few routes are
// checked as the whole site's run checks them. A route the targets do not hold is an error: its layout survey would not cover it.
import { readFile, writeFile } from 'node:fs/promises';

interface Targets {
	readonly routes: string[];
	readonly endpoints?: string[];
	readonly redirects?: string[];
	readonly unchecked?: unknown[];
}

/** The targets narrowed to `wanted`, or all of them when nothing is wanted. */
export function narrow(targets: Targets, wanted: readonly string[]): Targets {
	if (!wanted.length) return targets;
	const all = new Set([...targets.routes, ...(targets.endpoints ?? []), ...(targets.redirects ?? [])]);
	const unknown = wanted.filter((r) => !all.has(r));
	if (unknown.length) throw new Error(`not routes of the targets: ${unknown.join(', ')}`);
	const keep = new Set(wanted);
	return { routes: targets.routes.filter((r) => keep.has(r)), endpoints: (targets.endpoints ?? []).filter((r) => keep.has(r)), redirects: (targets.redirects ?? []).filter((r) => keep.has(r)), unchecked: [] };
}

async function main(): Promise<void> {
	const [from, to, ...wanted] = process.argv.slice(2);
	if (!from || !to) {
		console.error('usage: check-routes.ts <targets.json> <out.json> [<route>...]');
		process.exit(2);
	}
	const out = narrow(JSON.parse(await readFile(from, 'utf8')) as Targets, wanted);
	await writeFile(to, `${JSON.stringify(out)}\n`);
	console.log(`${out.routes.length} routes, ${out.endpoints?.length ?? 0} endpoints, ${out.redirects?.length ?? 0} redirects to check`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
