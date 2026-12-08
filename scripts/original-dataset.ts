#!/usr/bin/env node
// The original's dataset as release assets of the original's own release (original-<site>-<originalId12>):
//   node scripts/original-dataset.ts upload <dir> --tag <tag>
//       one asset per route bucket (its tables and blobs), one for the site-wide tables, then the manifest last: the commit point
//   node scripts/original-dataset.ts download --tag <tag> --targets <file> --out <dir> [--name <dataset>] [--shard <i>/<n>]
//       the recording of the targets' routes (or of a producer shard's routes among them) at this checker's producer versions:
//       of every dataset of one set of conditions that holds a table of them at its version, newest first, the manifest, the
//       site-wide tables and those routes' buckets, read as one (merge.ts: each route's table from the dataset compose.ts
//       chooses); none written when no dataset holds any
//   node scripts/original-dataset.ts held --tag <tag> --out <routes.json>
//       the routes whose journeys a check reads from the recording, from the manifests alone
//   node scripts/original-dataset.ts stale --tag <tag> --targets <file> --out <routes.json>
//       the targets' routes a production against the recording has work on, and how many (recording-refresh.yml)
//   node scripts/original-dataset.ts name <dir>
//       the dataset's asset prefix: dataset-<tables and their versions>-<conditions>-<routes>
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { digest } from '../src/data/codec.ts';
import { choose, entryOf } from '../src/data/original/compose.ts';
import { bucketOf, SITE_TABLES, TABLES, type Manifest } from '../src/data/original/dataset.ts';
import { readLock } from '../src/data/original/lock.ts';
import { mergeDatasets } from '../src/data/original/merge.ts';
import { shardRoutes } from '../src/data/original/run-produce.ts';
import { blobsDir, tableFile, type ProducerVersions } from '../src/data/original/store.ts';

const [command, ...args] = process.argv.slice(2);
const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { tag: { type: 'string' }, targets: { type: 'string' }, out: { type: 'string' }, name: { type: 'string' }, repo: { type: 'string' }, shard: { type: 'string' } } });
const repo = values.repo ?? process.env.GITHUB_REPOSITORY;
const gh = (...a: string[]) => execFileSync('gh', [...a, ...(repo ? ['-R', repo] : [])], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

/** A dataset's assets are named by the tables it holds at their producer versions, the conditions it was produced under and its routes. */
export const datasetName = (manifest: Manifest): string => `dataset-${digest(TABLES.filter((t) => manifest.tables[t]).map((t) => [t, manifest.tables[t]!.producerVersion])).slice(0, 8)}-${manifest.conditionsId.slice(0, 12)}-${digest([...manifest.routes].sort()).slice(0, 8)}`;

/** Every dataset's manifest in the release, by asset prefix. */
function manifestsIn(tag: string, stage: string): { readonly name: string; readonly manifest: Manifest }[] {
	mkdirSync(stage, { recursive: true });
	const names = gh('release', 'view', tag, '--json', 'assets', '--jq', '.assets[].name').split('\n').filter((n) => /^dataset-.+-manifest\.json$/.test(n)).map((n) => n.replace(/-manifest\.json$/, ''));
	return names.map((name) => {
		gh('release', 'download', tag, '-p', `${name}-manifest.json`, '-D', stage, '--clobber');
		return { name, manifest: JSON.parse(readFileSync(join(stage, `${name}-manifest.json`), 'utf8')) as Manifest };
	});
}

/**
 * The datasets a recording of `routes` reads, newest first: those of the conditions held by the dataset holding a current table of
 * most of the routes, each holding a table of some route at this checker's version.
 */
function recordingOf(all: readonly { readonly name: string; readonly manifest: Manifest }[], routes: readonly string[], versions: ProducerVersions) {
	const current = (m: Manifest, route: string) => {
		const entry = entryOf(m, route);
		return Boolean(entry && TABLES.some((t) => entry.rows[t] !== undefined && m.tables[t]?.producerVersion === versions[t].version));
	};
	const holding = all.map((c) => ({ ...c, holds: routes.filter((r) => current(c.manifest, r)).length })).filter((c) => c.holds > 0);
	const best = [...holding].sort((a, b) => b.holds - a.holds)[0];
	if (!best) return [];
	const newest = holding.filter((c) => c.manifest.conditionsId === best.manifest.conditionsId).sort((a, b) => (a.manifest.producedAt < b.manifest.producedAt ? 1 : a.manifest.producedAt > b.manifest.producedAt ? -1 : 0));
	// A dataset holding no route's table at this version that a newer one does not hold already is not downloaded.
	const covered = new Set<string>();
	return newest.filter((c) => {
		const adds = routes.flatMap((r) => {
			const entry = entryOf(c.manifest, r);
			return TABLES.filter((t) => entry?.rows[t] !== undefined && c.manifest.tables[t]?.producerVersion === versions[t].version).map((t) => `${t}\u0000${r}`);
		}).filter((k) => !covered.has(k));
		for (const k of adds) covered.add(k);
		return adds.length > 0;
	});
}
const pad = (b: number) => String(b).padStart(2, '0');

function pack(dir: string, files: readonly string[], to: string): void {
	const present = files.filter((f) => existsSync(join(dir, f)));
	if (!present.length) return;
	execFileSync('sh', ['-c', `tar -C "$0" -cf - "$@" | zstd -T0 -3 -q -o "${to}"`, dir, ...present]);
}

function unpack(file: string, dir: string): void {
	mkdirSync(dir, { recursive: true });
	execFileSync('sh', ['-c', `zstd -d -q -c "$0" | tar -C "$1" -xf -`, file, dir]);
}

const manifestOf = (dir: string) => JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest;

if (command === 'name') {
	process.stdout.write(`${datasetName(manifestOf(resolve(positionals[0] ?? '.')))}\n`);
} else if (command === 'upload') {
	const dir = resolve(positionals[0] ?? '');
	if (!values.tag || !existsSync(join(dir, 'manifest.json'))) throw new Error('upload <committed dataset dir> --tag <the original release>');
	const manifest = manifestOf(dir);
	const name = datasetName(manifest);
	const already = gh('release', 'view', values.tag, '--json', 'assets', '--jq', '.assets[].name').split('\n');
	if (already.includes(`${name}-manifest.json`)) throw new Error(`${values.tag} already holds the dataset ${name}: a dataset is published once`);
	const stage = join(tmpdir(), `original-dataset-${process.pid}`);
	rmSync(stage, { recursive: true, force: true });
	mkdirSync(stage, { recursive: true });
	const buckets = [...new Set(TABLES.flatMap((t) => manifest.tables[t]?.buckets ?? []))].sort((a, b) => a - b);
	const assets: string[] = [];
	for (const b of buckets) {
		const to = join(stage, `${name}-bucket-${pad(b)}.tar.zst`);
		pack(dir, [...TABLES.filter((t) => !SITE_TABLES.has(t)).map((t) => tableFile(t, b)), blobsDir(b)], to);
		if (existsSync(to)) assets.push(to);
	}
	const site = join(stage, `${name}-site.tar.zst`);
	pack(dir, [...[...SITE_TABLES].map((t) => tableFile(t)), blobsDir()], site);
	if (existsSync(site)) assets.push(site);
	// Release assets stop at 1,000 a release: upload a few at a time, the manifest after every bucket.
	for (let i = 0; i < assets.length; i += 16) gh('release', 'upload', values.tag, ...assets.slice(i, i + 16));
	execFileSync('cp', [join(dir, 'manifest.json'), join(stage, `${name}-manifest.json`)]);
	gh('release', 'upload', values.tag, join(stage, `${name}-manifest.json`));
	rmSync(stage, { recursive: true, force: true });
	process.stdout.write(`published ${name} to ${values.tag}: ${assets.length} assets and its manifest\n`);
} else if (command === 'held') {
	// The routes whose journeys a check reads from the recording, from the manifests alone: what a check reads, not observes.
	// Without the rows at hand a digest is taken as named, so a route counted here can still be observed live, never the reverse.
	if (!values.tag || !values.out) throw new Error('held --tag <the original release> --out <routes.json>');
	const lock = await readLock();
	const stage = join(tmpdir(), `original-held-${process.pid}`);
	const all = manifestsIn(values.tag, stage);
	const every = [...new Set(all.flatMap((c) => c.manifest.routes))];
	const chosen = recordingOf(all, every, lock.producers);
	const routes = every.filter((r) => choose(chosen.map((c) => c.manifest), r, lock.producers).has('journeys'));
	rmSync(stage, { recursive: true, force: true });
	writeFileSync(resolve(values.out), `${JSON.stringify({ routes })}\n`);
	process.stdout.write(`${routes.length} routes' journeys held at this checker's producer versions by ${chosen.map((c) => c.name).join(' + ') || 'no dataset'} in ${values.tag}\n`);
} else if (command === 'stale') {
	// The routes of the targets a production against the recording has work on, from the manifests alone: those missing a table
	// at this checker's producer versions, and every route when the layout survey moved (the producer then compares each route's
	// layout owners and explores again only where they changed). Writes them as a targets file; prints how many.
	if (!values.tag || !values.targets || !values.out) throw new Error('stale --tag <the original release> --targets <file> --out <routes.json>');
	const lock = await readLock();
	const stage = join(tmpdir(), `original-stale-${process.pid}`);
	const routes = (JSON.parse(readFileSync(resolve(values.targets), 'utf8')) as { routes: string[] }).routes;
	const chosen = recordingOf(manifestsIn(values.tag, stage), routes, lock.producers).map((c) => c.manifest);
	rmSync(stage, { recursive: true, force: true });
	const surveyed = chosen.some((m) => m.tables.layout_survey?.producerVersion === lock.producers.layout_survey.version);
	const tables = TABLES.filter((t) => !SITE_TABLES.has(t));
	const lacking = new Map<string, readonly string[]>(routes.map((r) => {
		const held = choose(chosen, r, lock.producers);
		return [r, tables.filter((t) => !held.has(t))];
	}));
	const stale = routes.filter((r) => !surveyed || lacking.get(r)!.length);
	writeFileSync(resolve(values.out), `${JSON.stringify({ routes: stale })}\n`);
	const per = tables.map((t) => `${t} ${routes.filter((r) => lacking.get(r)!.includes(t)).length}`);
	process.stderr.write(`${stale.length} of ${routes.length} routes have work${surveyed ? '' : ' (the layout survey moved: each route compares its layout owners)'}; routes lacking each table: ${per.join(', ')}\n`);
	process.stdout.write(`${stale.length}\n`);
} else if (command === 'download') {
	if (!values.tag || !values.targets || !values.out) throw new Error('download --tag <the original release> --targets <file> --out <dir> [--name <dataset>] [--shard <i>/<n>]');
	const lock = await readLock();
	const out = resolve(values.out);
	mkdirSync(out, { recursive: true });
	const shard = values.shard ? /^(\d+)\/(\d+)$/.exec(values.shard) : undefined;
	if (values.shard && !shard) throw new Error('--shard is <index>/<count>, from 0');
	const targets = (JSON.parse(readFileSync(resolve(values.targets), 'utf8')) as { routes: string[] }).routes;
	const routes = shard ? shardRoutes(targets, { index: Number(shard[1]), count: Number(shard[2]) }) : targets;
	const manifests = join(out, '.manifests');
	const all = manifestsIn(values.tag, manifests).filter((c) => !values.name || c.name === values.name);
	const chosen = recordingOf(all, routes, lock.producers);
	if (!chosen.length) {
		rmSync(manifests, { recursive: true, force: true });
		process.stdout.write(`${values.tag} holds no table of any of the ${routes.length} routes asked for at this checker's producer versions; it holds ${all.map((c) => c.name).join(', ') || 'none'}\n`);
		process.exit(0);
	}
	const stage = join(out, '.download');
	const dirs: string[] = [];
	for (const { name, manifest } of chosen) {
		const dir = join(stage, name);
		const parts = join(dir, '.parts');
		mkdirSync(parts, { recursive: true });
		execFileSync('cp', [join(manifests, `${name}-manifest.json`), join(dir, 'manifest.json')]);
		const held = new Set(TABLES.flatMap((t) => manifest.tables[t]?.buckets ?? []));
		const buckets = [...new Set(routes.filter((r) => entryOf(manifest, r)).map(bucketOf))].filter((b) => held.has(b));
		for (const p of [...buckets.map((b) => `${name}-bucket-${pad(b)}.tar.zst`), `${name}-site.tar.zst`]) {
			try {
				gh('release', 'download', values.tag, '-p', p, '-D', parts, '--clobber');
			} catch (error) {
				if (!p.endsWith('-site.tar.zst')) throw error;
			}
		}
		for (const f of readdirSync(parts)) unpack(join(parts, f), dir);
		rmSync(parts, { recursive: true, force: true });
		dirs.push(dir);
	}
	rmSync(manifests, { recursive: true, force: true });
	const got = await mergeDatasets(dirs, out, routes, lock.producers);
	const merged = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')) as Manifest;
	rmSync(stage, { recursive: true, force: true });
	const per = TABLES.filter((t) => !SITE_TABLES.has(t)).map((t) => `${t} ${got.filter((r) => merged.produced?.[r]?.rows[t] !== undefined).length}`);
	process.stdout.write(`downloaded ${chosen.map((c) => c.name).join(' + ')}: ${got.length} of the ${routes.length} routes asked for (routes held per table: ${per.join(', ')})\n`);
} else {
	process.stderr.write('usage: original-dataset.ts upload <dir> --tag <tag> | held --tag <tag> --out <routes.json> | stale --tag <tag> --targets <file> --out <routes.json> | download --tag <tag> --targets <file> --out <dir> [--name <dataset>] [--shard <i>/<n>] | name <dir>\n');
	process.exit(2);
}
