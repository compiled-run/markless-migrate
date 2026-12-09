#!/usr/bin/env node
// The canary of datasets.lock (design §3.2, §8): the original's tables produced by this checkout's producers on a fixed set
// of pages, so two checkouts' rows can be compared and a producer change told apart from a change of what it records.
//   node scripts/datasets-canary.ts produce <dir> [--old <origin> --targets <file>] [--shard <k>/<n>]
//       without --old, the bug corpus's micro-site, served here; every route is surveyed for its layout controls, as a
//       production surveys the site, and with --shard only every n-th route from the k-th is produced (a part, committed
//       by diff once every shard's part is in)
//   node scripts/datasets-canary.ts runs
//       the jobs as JSON, one shard of one production each on CI (datasets.yml's matrix)
//   node scripts/datasets-canary.ts diff <base 1> <base 2> <head 1> <head 2> [--out <diff.json>]
//   node scripts/datasets-canary.ts diff --root <dir> [--out <diff.json>]
//       with --root, each production is put together from its shards' folders under <dir> (canary-<side>-<run>-<shard>)
//       two runs a side: a field family differing within a side is named as nondeterministic and fails the canary; one alike
//       within each side and different between them is a change that sticks, which needs a version bump
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { survey } from '../src/check/journeys.ts';
import { layoutOwners, type SurveyRow } from '../src/check/layout-survey.ts';
import { originalConditions, writesAllowed } from '../src/check/run.ts';
import { VIEWPORTS } from '../src/check/types.ts';
// A namespace: this script runs in the base checkout too, whose canary module may predate CANARY_RUNS (only diff and runs read it, at head).
import * as canaryModule from '../src/data/original/canary.ts';
import { keys, ownersDigest, SITE_TABLES, TABLES, type Manifest, type Table } from '../src/data/original/dataset.ts';
import { readLock } from '../src/data/original/lock.ts';
import * as produce from '../src/data/original/produce.ts';
import { commitDataset, Dataset, DatasetWriter, mergeParts, type ProducerVersions } from '../src/data/original/store.ts';
import { isSwitched } from '../src/switch/state.ts';
import { ORIGINAL } from '../test/corpus/site.ts';

const [command, ...args] = process.argv.slice(2);
const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { old: { type: 'string' }, targets: { type: 'string' }, out: { type: 'string' }, root: { type: 'string' }, shard: { type: 'string' } } });

async function microSite(): Promise<{ origin: string; close: () => void }> {
	const server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		const body = path === '/' ? ORIGINAL['/docs'] : ORIGINAL[path];
		if (body === undefined) return void res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title>');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(body);
	});
	// One port for both checkouts' canaries: every row that names the page's address names the same one.
	await new Promise<void>((done, fail) => server.once('error', fail).listen(Number(process.env.CANARY_PORT ?? 47311), '127.0.0.1', () => done()));
	return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => (server.closeAllConnections(), server.close()) };
}

if (command === 'produce') {
	const dir = resolve(positionals[0] ?? '');
	const [k, n] = (values.shard ?? '0/1').split('/').map(Number) as [number, number];
	if (!Number.isInteger(k) || !Number.isInteger(n) || k < 0 || k >= n) throw new Error('--shard is <k>/<n>, k from 0 to n-1');
	const site = values.old ? undefined : await microSite();
	const origin = values.old ?? site!.origin;
	const routes = values.targets ? (JSON.parse(readFileSync(resolve(values.targets), 'utf8')) as { routes: string[] }).routes : Object.keys(ORIGINAL).sort();
	const options = { oldOrigin: origin, newOrigin: origin };
	const conditions = originalConditions(options);
	const writer = new DatasetWriter(dir, { site: 'canary', originalId: '0'.repeat(64), conditions, versions: (await readLock()).producers, routes, runner: 'canary', shard: `${k}-of-${n}` });
	const env = defaultEnv(origin, { sendWrites: writesAllowed(options) });
	const browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
	try {
		// Every route surveyed, in every shard, as a production surveys the site (a survey that fails is tried once more, and a
		// route failing twice owns no shared control): each shard deals the layout controls alike, and the first writes the rows.
		const surveyed: SurveyRow[] = [];
		for (const route of routes) surveyed.push(await survey(browser, env, route, VIEWPORTS[0]!).catch(() => survey(browser, env, route, VIEWPORTS[0]!)).then((found): SurveyRow => ({ route, ...found }), (): SurveyRow => ({ route, layout: [], own: 0, failed: true })));
		if (k === 0) for (const row of surveyed) await writer.add('layout_survey', keys.route(row.route), undefined, row);
		const owners = layoutOwners(surveyed);
		for (const route of routes.filter((_, i) => i % n === k)) {
			const seen = await produce.observeOriginal(browser, env, route, { viewports: VIEWPORTS, explore: { owner: (signature: string) => owners.get(signature.split(' > ')[0]!), serves: (path) => isSwitched([route], path) } });
			await produce.writeObserved(writer, route, seen, { owners: ownersDigest(owners) });
		}
		await writer.close();
		if (n === 1) await commitDataset(dir);
	} finally {
		await browser.close();
		site?.close();
	}
	process.stdout.write(`canary: ${routes.filter((_, i) => i % n === k).length} of ${routes.length} routes produced into ${dir}${n > 1 ? ` (shard ${k} of ${n}; diff commits it with the others)` : ''}\n`);
} else if (command === 'runs') {
	process.stdout.write(`${JSON.stringify(canaryModule.CANARY_JOBS)}\n`);
} else if (command === 'diff') {
	// With --root, each production's shards are put together and committed: a route no shard produced, or two did, refuses it.
	const dirs = values.root
		? await Promise.all(
				canaryModule.CANARY_RUNS.map(async (r) => {
					const into = await mkdtemp(join(tmpdir(), `${canaryModule.canaryDir(r)}-`));
					await mergeParts(into, canaryModule.CANARY_JOBS.filter((j) => j.side === r.side && j.run === r.run).map((j) => resolve(values.root!, canaryModule.canaryJobDir(j))));
					await commitDataset(into);
					return into;
				}),
			)
		: positionals;
	if (dirs.length !== 4) throw new Error('diff <base run 1> <base run 2> <head run 1> <head run 2> | diff --root <dir>');
	// Each production is read at the producer versions it was made at: the two sides' locks may name others (a dispatched canary
	// of two commits a version raise lies between), and a table read at another version than its own would read as no rows.
	const lock = await readLock();
	const own = (dir: string) => {
		const tables = (JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest).tables;
		return Object.fromEntries(TABLES.map((t) => [t, tables[t] ? { version: tables[t].producerVersion, closure: tables[t].closure } : lock.producers[t]])) as ProducerVersions;
	};
	const [b0, b1, h0, h1] = await Promise.all(dirs.map((dir) => Dataset.open(resolve(dir), { versions: own(resolve(dir)), tables: [] })));
	const routes = b0!.manifest.routes;
	if ([b1, h0, h1].some((d) => JSON.stringify(d!.manifest.routes) !== JSON.stringify(routes))) throw new Error('the four canaries hold other routes');
	const datasets = { base: [b0!, b1!], head: [h0!, h1!] };
	const rowsOf = (d: Dataset, table: Table) => (SITE_TABLES.has(table) ? (d.holds(table) ? d.site(table) : []) : routes.flatMap((r) => (d.holds(table, r) ? d.rows(table, r) : [])));
	const result = canaryModule.canary(TABLES, (side, run, table) => new Map(rowsOf(datasets[side][run]!, table as Table).map((row) => [row.key, row.value] as const)));
	const text = `${JSON.stringify(result, null, '\t')}\n`;
	if (values.out) await writeFile(resolve(values.out), text);
	process.stdout.write(text);
	if (result.nondeterministic.length) {
		process.stderr.write(`canary: the producers are not deterministic in ${result.nondeterministic.length} field families, so no change there can be told from noise:\n${result.nondeterministic.map((n) => `  ${n.table} ${n.family} (${n.side}, ${n.rows} rows)`).join('\n')}\n`);
		process.exit(1);
	}
} else {
	process.stderr.write('usage: datasets-canary.ts produce <dir> [--old <origin> --targets <file>] [--shard <k>/<n>] | runs | diff (<base 1> <base 2> <head 1> <head 2> | --root <dir>) [--out <diff.json>]\n');
	process.exit(2);
}
