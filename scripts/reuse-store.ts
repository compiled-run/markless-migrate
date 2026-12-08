// The reuse store every run reads and writes, whatever its ref: each route's folder of a `check --reuse` directory
// (ship-key.ts `routeDir`) as two release assets, its kept results (small, what the pipeline's selection reads for every
// route) on the release `check-reuse-<site>-results` and its stage rows and run-level measurements on
// `check-reuse-<site>-rows`, each `<route folder>.tar.zst`.
//   reuse-store.ts pull <site> <dir> <targets.json> [--results-only]   fetches the targets' routes into <dir>
//   reuse-store.ts push <site> <dir> [--days <n>]                       sends back every route folder that changed since it was
//                                                                         fetched, first dropping what no check used in <n> days (30)
// Release assets, not the Actions cache: a cache a pull request or branch saves is visible to that ref alone, and a branch
// cannot read what another branch saved, while every run with the repository's token reads and writes a release; the cache
// is also one 10 GB for the whole repository, and the shadcn port's rows are about 6.4 GB compressed (docs/check.md).
// Two runs that write one route's folder at once: the last one stays, and the other's entries are observed again next time.
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { routeDir } from '../src/check/ship-key.ts';

const PULLED = '.pulled.json';
const DAYS = 30;
const CONCURRENCY = 12;
const RESULT = /^result-.*\.json$/;

type Part = 'results' | 'rows';
type Manifest = Record<string, Record<string, number>>;

const repo = () => process.env.GITHUB_REPOSITORY ?? 'compiled-run/markless-migrate';
const tagOf = (site: string, part: Part) => `check-reuse-${site}-${part}`;
const assetOf = (id: string, part: Part) => `${id}.${part}.tar.zst`;

async function token(): Promise<string> {
	const given = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
	if (given) return given;
	return (await run('gh', ['auth', 'token'])).trim();
}

/** Runs `cmd`; with `stdout`, resolves once what it wrote there is all written (a file's last bytes flushed), not only once it exits. */
async function run(cmd: string, args: readonly string[], input?: { stdin?: NodeJS.ReadableStream; stdout?: NodeJS.WritableStream }): Promise<string> {
	const child = spawn(cmd, args, { stdio: [input?.stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
	let out = '';
	let err = '';
	if (input?.stdin) input.stdin.pipe(child.stdin!);
	const written = input?.stdout ? pipeline(child.stdout!, input.stdout) : undefined;
	if (!input?.stdout) child.stdout!.on('data', (d) => (out += d));
	child.stderr!.on('data', (d) => (err += d));
	const code = await new Promise<number | null>((done, fail) => {
		child.on('error', fail);
		child.on('close', done);
	});
	await written;
	if (code !== 0) throw new Error(`${cmd} ${args.join(' ')}: exit ${code}: ${err.trim().slice(0, 400)}`);
	return out;
}

async function api(path: string, init: RequestInit = {}): Promise<Response> {
	return fetch(`https://api.github.com/repos/${repo()}${path}`, { ...init, headers: { authorization: `Bearer ${await token()}`, accept: 'application/vnd.github+json', ...(init.headers ?? {}) } });
}

/** The release's id and its assets by name, or undefined when there is no such release. */
async function release(tag: string): Promise<{ id: number; assets: Map<string, { id: number; size: number }> } | undefined> {
	const res = await api(`/releases/tags/${tag}`);
	if (res.status === 404) return undefined;
	if (!res.ok) throw new Error(`release ${tag}: ${res.status} ${await res.text()}`);
	const { id } = (await res.json()) as { id: number };
	const assets = new Map<string, { id: number; size: number }>();
	for (let page = 1; ; page++) {
		const list = (await (await api(`/releases/${id}/assets?per_page=100&page=${page}`)).json()) as { id: number; name: string; size: number }[];
		for (const a of list) assets.set(a.name, { id: a.id, size: a.size });
		if (list.length < 100) break;
	}
	return { id, assets };
}

async function ensureRelease(tag: string): Promise<{ id: number; assets: Map<string, { id: number; size: number }> }> {
	const found = await release(tag);
	if (found) return found;
	const res = await api('/releases', { method: 'POST', body: JSON.stringify({ tag_name: tag, name: tag, prerelease: true, body: 'check --reuse store: one asset per route (scripts/reuse-store.ts). Written by check runs; safe to delete, which only makes the next run check everything.' }) });
	if (!res.ok && res.status !== 422) throw new Error(`creating release ${tag}: ${res.status} ${await res.text()}`);
	return (await release(tag))!;
}

async function pool<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
	let next = 0;
	await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
		while (next < items.length) await work(items[next++]!);
	}));
}

/** Every file under `dir`, by path from it, with its size. */
async function filesOf(dir: string): Promise<Record<string, number>> {
	const out: Record<string, number> = {};
	for (const entry of await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])) {
		if (!entry.isFile()) continue;
		const path = join(entry.parentPath, entry.name);
		out[relative(dir, path)] = (await stat(path)).size;
	}
	return out;
}

const partOf = (file: string): Part => (RESULT.test(file) ? 'results' : 'rows');
const sameFiles = (a: Record<string, number> = {}, b: Record<string, number> = {}) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);
const partFiles = (files: Record<string, number>, part: Part) => Object.fromEntries(Object.entries(files).filter(([f]) => partOf(f) === part));

export async function pull(site: string, dir: string, routes: readonly string[], parts: readonly Part[]): Promise<{ readonly fetched: number; readonly bytes: number; readonly ms: number }> {
	const began = Date.now();
	await mkdir(dir, { recursive: true });
	let fetched = 0;
	let bytes = 0;
	const pulled: Manifest = JSON.parse(await readFile(join(dir, PULLED), 'utf8').catch(() => '{}'));
	for (const part of parts) {
		const found = await release(tagOf(site, part));
		if (!found) continue;
		await pool(routes, async (route) => {
			const id = basename(routeDir(dir, route));
			const asset = found.assets.get(assetOf(id, part));
			if (!asset) return;
			const at = join(dir, id);
			const archive = join(dir, `.${id}.${part}.tar.zst`);
			try {
				const res = await api(`/releases/assets/${asset.id}`, { headers: { accept: 'application/octet-stream' } });
				if (!res.ok || !res.body) throw new Error(`fetching ${assetOf(id, part)}: ${res.status}`);
				await mkdir(at, { recursive: true });
				await pipeline(res.body as unknown as NodeJS.ReadableStream, createWriteStream(archive));
				const unzst = spawn('zstd', ['-d', '--long=27', '-c', archive], { stdio: ['ignore', 'pipe', 'pipe'] });
				const unpacked = new Promise<number | null>((done) => unzst.on('close', done));
				await run('tar', ['-x', '-f', '-', '-C', at], { stdin: unzst.stdout! });
				if ((await unpacked) !== 0) throw new Error(`${archive} does not unpack`);
				fetched++;
				bytes += asset.size;
			} catch (error) {
				// A route the store cannot give back is checked as if it had never been kept: what part of it was unpacked goes.
				console.error(`reuse store: ${assetOf(id, part)} not used: ${(error as Error).message.split('\n')[0]}`);
				await rm(at, { recursive: true, force: true });
			} finally {
				await rm(archive, { force: true });
			}
		});
	}
	for (const route of routes) {
		const id = basename(routeDir(dir, route));
		const files = await filesOf(join(dir, id));
		if (Object.keys(files).length) pulled[id] = files;
	}
	await writeFile(join(dir, PULLED), JSON.stringify(pulled));
	return { fetched, bytes, ms: Date.now() - began };
}

export async function push(site: string, dir: string, days = DAYS, now = Date.now()): Promise<{ readonly pushed: number; readonly bytes: number; readonly pruned: number; readonly ms: number }> {
	const began = Date.now();
	const pulled: Manifest = JSON.parse(await readFile(join(dir, PULLED), 'utf8').catch(() => '{}'));
	const ids = (await readdir(dir, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name);
	let pruned = 0;
	const work: { id: string; part: Part; files: string[] }[] = [];
	for (const id of ids) {
		const at = join(dir, id);
		// What no check used (read or wrote) in `days` days goes; a stage row and the blobs it reads are marked used together.
		for (const [file] of Object.entries(await filesOf(at))) {
			if (now - (await stat(join(at, file))).mtimeMs > days * 86_400_000) {
				await rm(join(at, file));
				pruned++;
			}
		}
		const files = await filesOf(at);
		for (const part of ['results', 'rows'] as const) {
			const mine = partFiles(files, part);
			if (sameFiles(mine, partFiles(pulled[id] ?? {}, part))) continue;
			work.push({ id, part, files: Object.keys(mine) });
		}
	}
	const releases = { results: work.some((w) => w.part === 'results') ? await ensureRelease(tagOf(site, 'results')) : undefined, rows: work.some((w) => w.part === 'rows') ? await ensureRelease(tagOf(site, 'rows')) : undefined };
	let bytes = 0;
	await pool(work, async ({ id, part, files }) => {
		const rel = releases[part]!;
		const name = assetOf(id, part);
		const old = rel.assets.get(name);
		if (old) await api(`/releases/assets/${old.id}`, { method: 'DELETE' });
		if (!files.length) return;
		const archive = join(dir, `.${name}`);
		const tar = spawn('tar', ['-c', '-f', '-', '-C', join(dir, id), ...files.sort()], { stdio: ['ignore', 'pipe', 'inherit'] });
		const packed = new Promise<number | null>((done) => tar.on('close', done));
		await run('zstd', ['-3', '--long=27', '-T0', '-q', '-c'], { stdin: tar.stdout!, stdout: createWriteStream(archive) });
		if ((await packed) !== 0) throw new Error(`packing ${name} failed`);
		const size = (await stat(archive)).size;
		const res = await fetch(`https://uploads.github.com/repos/${repo()}/releases/${rel.id}/assets?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/zstd', 'content-length': String(size) }, body: createReadStream(archive) as unknown as BodyInit, duplex: 'half' } as RequestInit);
		if (!res.ok) throw new Error(`uploading ${name}: ${res.status} ${await res.text()}`);
		await rm(archive);
		bytes += size;
	});
	return { pushed: work.length, bytes, pruned, ms: Date.now() - began };
}

async function main(): Promise<void> {
	const [command, site, dir, targets] = process.argv.slice(2);
	if (command === 'pull' && site && dir && targets) {
		const { routes } = JSON.parse(await readFile(targets, 'utf8')) as { routes: string[] };
		const got = await pull(site, dir, routes, process.argv.includes('--results-only') ? ['results'] : ['results', 'rows']);
		console.log(`reuse store: fetched ${got.fetched} route asset${got.fetched === 1 ? '' : 's'} (${(got.bytes / 1e6).toFixed(1)} MB) for ${routes.length} routes in ${(got.ms / 1000).toFixed(1)} s`);
		return;
	}
	if (command === 'push' && site && dir) {
		const at = process.argv.indexOf('--days');
		const days = at > 0 ? Number(process.argv[at + 1]) : DAYS;
		const got = await push(site, dir, days);
		console.log(`reuse store: sent ${got.pushed} route asset${got.pushed === 1 ? '' : 's'} (${(got.bytes / 1e6).toFixed(1)} MB), dropped ${got.pruned} entr${got.pruned === 1 ? 'y' : 'ies'} unused for ${days} days, in ${(got.ms / 1000).toFixed(1)} s`);
		return;
	}
	console.error('usage: reuse-store.ts pull <site> <dir> <targets.json> [--results-only] | push <site> <dir> [--days <n>]');
	process.exit(2);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
