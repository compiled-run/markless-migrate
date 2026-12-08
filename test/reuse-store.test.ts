import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { pull, push } from '../scripts/reuse-store.ts';
import { routeDir } from '../src/check/ship-key.ts';

// A GitHub releases API in memory: releases by tag, assets by name.
const releases = new Map<string, { id: number; assets: Map<string, { id: number; bytes: Buffer }> }>();
let next = 1;
const real = globalThis.fetch;
before(() => {
	process.env.GH_TOKEN = 'test';
	globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
		const url = new URL(String(input));
		const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
		const tag = /\/releases\/tags\/(.+)$/.exec(url.pathname)?.[1];
		if (tag) {
			const r = releases.get(tag);
			return r ? json({ id: r.id }) : json({}, 404);
		}
		const byId = (id: number) => [...releases.values()].find((r) => r.id === id)!;
		if (url.pathname.endsWith('/releases') && init.method === 'POST') {
			const { tag_name } = JSON.parse(String(init.body));
			releases.set(tag_name, { id: next++, assets: new Map() });
			return json({}, 201);
		}
		const list = /\/releases\/(\d+)\/assets$/.exec(url.pathname);
		if (list && url.host === 'api.github.com') {
			const page = Number(url.searchParams.get('page'));
			return json(page > 1 ? [] : [...byId(Number(list[1])).assets].map(([name, a]) => ({ id: a.id, name, size: a.bytes.length })));
		}
		if (list && url.host === 'uploads.github.com') {
			const chunks: Buffer[] = [];
			for await (const c of init.body as unknown as AsyncIterable<Buffer>) chunks.push(Buffer.from(c));
			byId(Number(list[1])).assets.set(url.searchParams.get('name')!, { id: next++, bytes: Buffer.concat(chunks) });
			return json({}, 201);
		}
		const asset = /\/releases\/assets\/(\d+)$/.exec(url.pathname);
		if (asset) {
			for (const r of releases.values()) for (const [name, a] of r.assets) if (a.id === Number(asset[1])) {
				if (init.method === 'DELETE') return (r.assets.delete(name), new Response(null, { status: 204 }));
				return new Response(new Uint8Array(a.bytes));
			}
			return json({}, 404);
		}
		throw new Error(`unexpected ${url}`);
	}) as typeof fetch;
});
after(() => void (globalThis.fetch = real));

const put = async (dir: string, route: string, rel: string, value: string, at = new Date()) => {
	const path = join(routeDir(dir, route), rel);
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, value);
	await utimes(path, at, at);
};

test('every run reads and writes the store: a route folder sent by one run is fetched by the next, with its files and times, and sent again only when it changed', async () => {
	const one = await mkdtemp(join(tmpdir(), 'store-'));
	const old = new Date('2026-12-01T00:00:00.000Z');
	await put(one, '/a', 'result-k1.json', '{"checkedAt":"x"}', old);
	await put(one, '/a', 'rows/r1.json', '{"stage":"load"}', old);
	await put(one, '/a', 'rows/blobs/abc', 'png', old);
	await put(one, '/b', 'run-stages/n1.json', '{"value":1}', old);
	const sent = await push('site', one, 30, Date.parse('2026-12-07T00:00:00.000Z'));
	assert.equal(sent.pushed, 3, "/a's results and rows, /b's rows");
	assert.deepEqual([...releases.get('check-reuse-site-results')!.assets.keys()], [`${routeDir('', '/a')}.results.tar.zst`]);

	// The pipeline's selection fetches results alone; a shard fetches both.
	const select = await mkdtemp(join(tmpdir(), 'store-'));
	assert.equal((await pull('site', select, ['/a', '/b', '/c'], ['results'])).fetched, 1);
	await assert.rejects(readFile(join(routeDir(select, '/a'), 'rows/r1.json')));
	const shard = await mkdtemp(join(tmpdir(), 'store-'));
	assert.equal((await pull('site', shard, ['/a', '/b'], ['results', 'rows'])).fetched, 3);
	assert.equal(await readFile(join(routeDir(shard, '/a'), 'rows/blobs/abc'), 'utf8'), 'png');
	assert.equal((await stat(join(routeDir(shard, '/a'), 'rows/r1.json'))).mtime.toISOString(), old.toISOString());

	// Nothing written: nothing sent. A row written for /b: /b's rows alone are sent.
	assert.equal((await push('site', shard, 30, Date.parse('2026-12-07T00:00:00.000Z'))).pushed, 0);
	await put(shard, '/b', 'run-stages/n2.json', '{"value":2}');
	assert.equal((await push('site', shard, 30, Date.parse('2026-12-07T00:00:00.000Z'))).pushed, 1);
	const again = await mkdtemp(join(tmpdir(), 'store-'));
	await pull('site', again, ['/b'], ['rows']);
	assert.equal(await readFile(join(routeDir(again, '/b'), 'run-stages/n2.json'), 'utf8'), '{"value":2}');
});

test('what no check used in the last days is dropped when its route is sent', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'store-'));
	await put(dir, '/p', 'rows/stale.json', 'x', new Date('2026-10-01T00:00:00.000Z'));
	await put(dir, '/p', 'rows/used.json', 'y', new Date('2026-12-06T00:00:00.000Z'));
	const got = await push('pruned', dir, 30, Date.parse('2026-12-07T00:00:00.000Z'));
	assert.equal(got.pruned, 1);
	const back = await mkdtemp(join(tmpdir(), 'store-'));
	await pull('pruned', back, ['/p'], ['rows']);
	await assert.rejects(readFile(join(routeDir(back, '/p'), 'rows/stale.json')));
	assert.equal(await readFile(join(routeDir(back, '/p'), 'rows/used.json'), 'utf8'), 'y');
});

test('a route folder of many megabytes goes and comes back byte for byte, and one the store cannot give back is checked as if never kept', async () => {
	const { randomBytes } = await import('node:crypto');
	const dir = await mkdtemp(join(tmpdir(), 'store-'));
	const big = randomBytes(6_000_000).toString('base64');
	await put(dir, '/big', 'rows/blobs/big', big);
	await push('big', dir, 30, Date.now());
	const back = await mkdtemp(join(tmpdir(), 'store-'));
	assert.equal((await pull('big', back, ['/big'], ['rows'])).fetched, 1);
	assert.equal(await readFile(join(routeDir(back, '/big'), 'rows/blobs/big'), 'utf8'), big);
	// A broken asset: the route is left out, the run goes on.
	const asset = [...releases.get('check-reuse-big-rows')!.assets.values()][0]!;
	asset.bytes = asset.bytes.subarray(0, 1000);
	const broken = await mkdtemp(join(tmpdir(), 'store-'));
	assert.equal((await pull('big', broken, ['/big'], ['rows'])).fetched, 0);
	await assert.rejects(stat(routeDir(broken, '/big')));
});
