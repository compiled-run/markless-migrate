// Several datasets of one original and conditions read as one: the first production, the ones that recorded the routes a check
// found missing later, and the table productions that brought a table whose version moved up to date. Each route's table is
// taken from the dataset compose.ts chooses: at the reader's producer version, as a whole group, beside the inputs it was
// produced from. A table no dataset holds so for a route is left out, and a check observes it live.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { choose, chooseSite, entryOf } from './compose.ts';
import { bucketOf, GROUPS, groupInputs, SITE_TABLES, TABLES, type Manifest, type RouteEntry, type RowLine, type Table, type TableManifest } from './dataset.ts';
import { blobsDir, rowsDigest, tableFile, type ProducerVersions } from './store.ts';

/** Writes into `out` one dataset of `routes` at `versions`, each route's tables from the dataset holding them. Returns the routes held. */
export async function mergeDatasets(dirs: readonly string[], out: string, routes: readonly string[], versions: ProducerVersions): Promise<readonly string[]> {
	const manifests = await Promise.all(dirs.map(async (d) => JSON.parse(await readFile(join(d, 'manifest.json'), 'utf8')) as Manifest));
	const first = manifests[0];
	if (!first) throw new Error('mergeDatasets: no dataset given');
	const other = manifests.findIndex((m) => m.v !== first.v || m.originalId !== first.originalId || m.conditionsId !== first.conditionsId);
	if (other >= 0) throw new Error(`${dirs[other]} is a dataset of another original or conditions than ${dirs[0]}`);
	// Each dataset's lines by file and route, read once.
	const files = new Map<string, Map<string, string[]>>();
	const linesOf = async (i: number, name: string): Promise<Map<string, string[]>> => {
		const at = `${i}\u0000${name}`;
		let byRoute = files.get(at);
		if (byRoute) return byRoute;
		byRoute = new Map();
		files.set(at, byRoute);
		const path = join(dirs[i]!, name);
		if (existsSync(path))
			for (const text of (await readFile(path, 'utf8')).split('\n')) {
				if (!text) continue;
				const route = (JSON.parse(text) as RowLine).route ?? '';
				(byRoute.get(route) ?? byRoute.set(route, []).get(route)!).push(text);
			}
		return byRoute;
	};
	const lines = async (i: number, table: Table, route: string) => (await linesOf(i, tableFile(table, bucketOf(route)))).get(route) ?? [];
	const known = new Map<string, string>();
	for (const route of routes) for (const t of TABLES) if (!SITE_TABLES.has(t)) for (const i of dirs.keys()) if (entryOf(manifests[i]!, route)?.rows[t] !== undefined) known.set(`${i}\u0000${t}\u0000${route}`, rowsDigest(await lines(i, t, route)));
	const digestOf = (i: number, t: Table, route: string) => known.get(`${i}\u0000${t}\u0000${route}`);

	const written = new Map<string, string[]>();
	const produced: Record<string, RouteEntry> = {};
	const counts = new Map<Table, { rows: number; buckets: Set<number>; from: number }>();
	for (const route of routes) {
		const chosen = choose(manifests, route, versions, digestOf);
		if (!chosen.size) continue;
		const rows: Partial<Record<Table, string>> = {};
		for (const [t, i] of chosen) {
			const got = await lines(i, t, route);
			const d = rowsDigest(got);
			const recorded = manifests[i]!.produced?.[route]?.rows[t];
			if (recorded !== undefined && recorded !== d) throw new Error(`${dirs[i]}: its ${t} rows of ${route} are not the rows its manifest names`);
			rows[t] = d;
			const name = tableFile(t, bucketOf(route));
			(written.get(name) ?? written.set(name, []).get(name)!).push(...got);
			const c = counts.get(t) ?? counts.set(t, { rows: 0, buckets: new Set(), from: i }).get(t)!;
			c.rows += got.length;
			if (got.length) c.buckets.add(bucketOf(route));
		}
		// Each group's inputs as its production named them; a dataset produced before recorded none, its inputs its own rows.
		const inputs: Partial<Record<Table, Record<string, string>>> = {};
		for (const group of GROUPS) {
			const i = chosen.get(group[0]!);
			if (i === undefined) continue;
			const named = manifests[i]!.produced ? manifests[i]!.produced![route]!.inputs[group[0]!] : Object.fromEntries(groupInputs(group).filter((t) => chosen.get(t) === i).map((t) => [t, rows[t]!]));
			if (named && Object.keys(named).length) inputs[group[0]!] = { ...named };
		}
		produced[route] = { rows, inputs };
	}
	await mkdir(out, { recursive: true });
	for (const [name, got] of written) if (got.length) await writeFile(join(out, name), `${got.join('\n')}\n`);
	for (const [t, i] of chooseSite(manifests, versions)) {
		if (existsSync(join(dirs[i]!, tableFile(t)))) await copyFile(join(dirs[i]!, tableFile(t)), join(out, tableFile(t)));
		counts.set(t, { rows: manifests[i]!.tables[t]!.rows, buckets: new Set(), from: i });
	}
	// Blobs are named by their content: every dataset's copy of one is the same file.
	const held = routes.filter((r) => produced[r]);
	for (const bucket of [undefined, ...new Set(held.map(bucketOf))]) {
		for (const dir of dirs) {
			const from = join(dir, blobsDir(bucket));
			if (!existsSync(from)) continue;
			await mkdir(join(out, blobsDir(bucket)), { recursive: true });
			for (const f of await readdir(from)) if (!existsSync(join(out, blobsDir(bucket), f))) await copyFile(join(from, f), join(out, blobsDir(bucket), f));
		}
	}
	const tables = Object.fromEntries(
		TABLES.filter((t) => counts.has(t)).map((t): [Table, TableManifest] => {
			const c = counts.get(t)!;
			return [t, { producerVersion: versions[t].version, closure: manifests[c.from]!.tables[t]!.closure, rows: c.rows, buckets: [...c.buckets].sort((a, b) => a - b) }];
		}),
	) as Partial<Record<Table, TableManifest>>;
	const manifest: Manifest = { ...first, tables, routes: held, produced: Object.fromEntries(held.map((r) => [r, produced[r]!])) };
	await writeFile(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, '\t')}\n`);
	return held;
}
