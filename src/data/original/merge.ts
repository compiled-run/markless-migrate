// Several datasets of one original, conditions and producer versions read as one: the base production and the ones that
// recorded the routes a check found missing later. Each route's rows come from the first dataset given that holds it.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bucketOf, OPTIONAL_TABLES, SITE_TABLES, TABLES, type Manifest, type RowLine, type Table, type TableManifest } from './dataset.ts';
import { blobsDir, tableFile } from './store.ts';

const same = (a: Manifest, b: Manifest) => a.v === b.v && a.originalId === b.originalId && a.conditionsId === b.conditionsId && TABLES.every((t) => OPTIONAL_TABLES.has(t) || a.tables[t].producerVersion === b.tables[t].producerVersion);
// A table some of the datasets were produced without, or of another version, is left out of the merge: its stage is observed live.
const heldByAll = (manifests: readonly Manifest[], t: Table) => manifests.every((m) => m.tables[t] && m.tables[t].producerVersion === manifests[0]!.tables[t]?.producerVersion);

/** Writes into `out` one dataset of `routes`, each read from the first of `dirs` that holds it; the first's site-wide tables. Returns the routes held. */
export async function mergeDatasets(dirs: readonly string[], out: string, routes: readonly string[]): Promise<readonly string[]> {
	const manifests = await Promise.all(dirs.map(async (d) => JSON.parse(await readFile(join(d, 'manifest.json'), 'utf8')) as Manifest));
	const first = manifests[0];
	if (!first) throw new Error('mergeDatasets: no dataset given');
	const other = manifests.findIndex((m) => !same(first, m));
	if (other >= 0) throw new Error(`${dirs[other]} is a dataset of another original, conditions or producer versions than ${dirs[0]}`);
	const owner = new Map<string, number>();
	for (const route of routes) {
		const at = manifests.findIndex((m) => m.routes.includes(route));
		if (at >= 0) owner.set(route, at);
	}
	await mkdir(out, { recursive: true });
	const counts = Object.fromEntries(TABLES.map((t) => [t, { rows: 0, buckets: new Set<number>() }])) as Record<Table, { rows: number; buckets: Set<number> }>;
	const buckets = [...new Set([...owner.keys()].map(bucketOf))];
	const merged = TABLES.filter((t) => heldByAll(manifests, t));
	for (const table of merged) {
		const files = SITE_TABLES.has(table) ? [undefined] : buckets;
		for (const bucket of files) {
			const name = tableFile(table, bucket);
			const kept: string[] = [];
			for (const [i, dir] of dirs.entries()) {
				if (!existsSync(join(dir, name))) continue;
				for (const text of (await readFile(join(dir, name), 'utf8')).split('\n')) {
					if (!text) continue;
					const route = (JSON.parse(text) as RowLine).route;
					if (route === undefined ? i === 0 : owner.get(route) === i) kept.push(text);
				}
			}
			if (!kept.length) continue;
			await writeFile(join(out, name), `${kept.join('\n')}\n`);
			counts[table].rows += kept.length;
			if (bucket !== undefined) counts[table].buckets.add(bucket);
		}
	}
	// Blobs are named by their content: every dataset's copy of one is the same file.
	for (const bucket of [undefined, ...buckets]) {
		for (const dir of dirs) {
			const from = join(dir, blobsDir(bucket));
			if (!existsSync(from)) continue;
			await mkdir(join(out, blobsDir(bucket)), { recursive: true });
			for (const f of await readdir(from)) if (!existsSync(join(out, blobsDir(bucket), f))) await copyFile(join(from, f), join(out, blobsDir(bucket), f));
		}
	}
	const held = routes.filter((r) => owner.has(r));
	const tables = Object.fromEntries(merged.map((t): [Table, TableManifest] => [t, { ...first.tables[t], rows: counts[t].rows, buckets: [...counts[t].buckets].sort((a, b) => a - b) }])) as Record<Table, TableManifest>;
	const manifest: Manifest = { ...first, tables, routes: held };
	await writeFile(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, '\t')}\n`);
	return held;
}
