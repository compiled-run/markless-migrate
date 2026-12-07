#!/usr/bin/env node
// The original's dataset as release assets of the original's own release (original-<site>-<originalId12>):
//   node scripts/original-dataset.ts upload <dir> --tag <tag>
//       one asset per route bucket (its tables and blobs), one for the site-wide tables, then the manifest last: the commit point
//   node scripts/original-dataset.ts download --tag <tag> --targets <file> --out <dir> [--name <dataset>]
//       the manifest, the site-wide tables and the buckets of the targets' routes only, from the dataset holding most of them
//       and each later one holding routes it lacks, read as one; none written when no dataset holds any
//   node scripts/original-dataset.ts name <dir>
//       the dataset's asset prefix: dataset-<producer versions>-<conditions>
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { digest } from '../src/data/codec.ts';
import { bucketOf, OPTIONAL_TABLES, SITE_TABLES, TABLES, type Manifest } from '../src/data/original/dataset.ts';
import { readLock } from '../src/data/original/lock.ts';
import { mergeDatasets } from '../src/data/original/merge.ts';
import { blobsDir, tableFile } from '../src/data/original/store.ts';

const [command, ...args] = process.argv.slice(2);
const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { tag: { type: 'string' }, targets: { type: 'string' }, out: { type: 'string' }, name: { type: 'string' }, repo: { type: 'string' } } });
const repo = values.repo ?? process.env.GITHUB_REPOSITORY;
const gh = (...a: string[]) => execFileSync('gh', [...a, ...(repo ? ['-R', repo] : [])], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

/** The producer versions a dataset's name starts with: those of every table a dataset must hold. */
const required = (version: (t: (typeof TABLES)[number]) => number | undefined) => digest(TABLES.filter((t) => !OPTIONAL_TABLES.has(t)).map(version)).slice(0, 8);
/** The optional tables a dataset holds, with their versions, as a last part of its name (none for a dataset holding none). */
const optional = (manifest: Manifest) => TABLES.filter((t) => OPTIONAL_TABLES.has(t) && manifest.tables[t]).map((t) => [t, manifest.tables[t].producerVersion]);
/** A dataset's assets are named by the producer versions it holds, the conditions it was produced under and its routes. */
export const datasetName = (manifest: Manifest): string => `dataset-${required((t) => manifest.tables[t].producerVersion)}-${manifest.conditionsId.slice(0, 12)}-${digest([...manifest.routes].sort()).slice(0, 8)}${optional(manifest).length ? `-${digest(optional(manifest)).slice(0, 8)}` : ''}`;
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
	// Every route a dataset of this checker's producer versions holds, from the manifests alone: what a check reads, not observes.
	if (!values.tag || !values.out) throw new Error('held --tag <the original release> --out <routes.json>');
	const lock = await readLock();
	// Named as download picks them: by the required tables' versions, an optional table older or missing.
	const wanted = required((t) => lock.producers[t].version);
	const stage = join(tmpdir(), `original-held-${process.pid}`);
	mkdirSync(stage, { recursive: true });
	const names = gh('release', 'view', values.tag, '--json', 'assets', '--jq', '.assets[].name').split('\n').filter((n) => n.startsWith(`dataset-${wanted}-`) && n.endsWith('-manifest.json'));
	const routes = new Set<string>();
	for (const n of names) {
		gh('release', 'download', values.tag, '-p', n, '-D', stage, '--clobber');
		for (const r of (JSON.parse(readFileSync(join(stage, n), 'utf8')) as Manifest).routes) routes.add(r);
	}
	rmSync(stage, { recursive: true, force: true });
	writeFileSync(resolve(values.out), `${JSON.stringify({ routes: [...routes] })}\n`);
	process.stdout.write(`${routes.size} routes held by ${names.length} dataset(s) of producer versions ${wanted} in ${values.tag}\n`);
} else if (command === 'download') {
	if (!values.tag || !values.targets || !values.out) throw new Error('download --tag <the original release> --targets <file> --out <dir> [--name <dataset>]');
	const lock = await readLock();
	const out = resolve(values.out);
	mkdirSync(out, { recursive: true });
	const names = gh('release', 'view', values.tag, '--json', 'assets', '--jq', '.assets[].name').split('\n').filter((n) => /^dataset-.+-manifest\.json$/.test(n)).map((n) => n.replace(/-manifest\.json$/, ''));
	const wanted = required((t) => lock.producers[t].version);
	const candidates = values.name ? names.filter((n) => n === values.name) : names.filter((n) => n.startsWith(`dataset-${wanted}-`));
	const routes = (JSON.parse(readFileSync(resolve(values.targets), 'utf8')) as { routes: string[] }).routes;
	const manifests = join(out, '.manifests');
	mkdirSync(manifests, { recursive: true });
	// The datasets of this checker's producer versions and one set of conditions that hold the routes asked for: the one holding
	// most first, then each that holds routes the ones before lack (a later production of the routes a check found missing).
	const all = candidates.map((name) => {
		gh('release', 'download', values.tag!, '-p', `${name}-manifest.json`, '-D', manifests, '--clobber');
		return { name, manifest: JSON.parse(readFileSync(join(manifests, `${name}-manifest.json`), 'utf8')) as Manifest };
	});
	const holds = (m: Manifest, among: ReadonlySet<string>) => m.routes.filter((r) => among.has(r)).length;
	// Of datasets holding as many routes, the one holding more optional tables at this checker's versions: fewer stages observed live.
	const current = (m: Manifest) => TABLES.filter((t) => OPTIONAL_TABLES.has(t) && m.tables[t]?.producerVersion === lock.producers[t].version).length;
	const asked = new Set(routes);
	const best = all.filter((c) => holds(c.manifest, asked) > 0).sort((a, b) => holds(b.manifest, asked) - holds(a.manifest, asked) || current(b.manifest) - current(a.manifest) || a.manifest.routes.length - b.manifest.routes.length)[0];
	if (!best) {
		rmSync(manifests, { recursive: true, force: true });
		process.stdout.write(`${values.tag} holds no dataset of this checker's producer versions (${wanted}) with any of the ${routes.length} routes asked for; it holds ${names.join(', ') || 'none'}\n`);
		process.exit(0);
	}
	const chosen = [best];
	const left = new Set(routes.filter((r) => !best.manifest.routes.includes(r)));
	for (const c of all.filter((c) => c !== best && c.manifest.conditionsId === best.manifest.conditionsId).sort((a, b) => holds(b.manifest, left) - holds(a.manifest, left))) {
		if (!holds(c.manifest, left)) continue;
		chosen.push(c);
		for (const r of c.manifest.routes) left.delete(r);
	}
	const stage = join(out, '.download');
	const dirs: string[] = [];
	for (const { name, manifest } of chosen) {
		const dir = join(stage, name);
		const parts = join(dir, '.parts');
		mkdirSync(parts, { recursive: true });
		execFileSync('cp', [join(manifests, `${name}-manifest.json`), join(dir, 'manifest.json')]);
		const held = new Set(TABLES.flatMap((t) => manifest.tables[t]?.buckets ?? []));
		const buckets = [...new Set(routes.filter((r) => manifest.routes.includes(r)).map(bucketOf))].filter((b) => held.has(b));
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
	const got = await mergeDatasets(dirs, out, routes);
	rmSync(stage, { recursive: true, force: true });
	process.stdout.write(`downloaded ${chosen.map((c) => c.name).join(' + ')}: ${got.length} of the ${routes.length} routes asked for\n`);
} else {
	process.stderr.write('usage: original-dataset.ts upload <dir> --tag <tag> | held --tag <tag> --out <routes.json> | download --tag <tag> --targets <file> --out <dir> [--name <dataset>] | name <dir>\n');
	process.exit(2);
}
