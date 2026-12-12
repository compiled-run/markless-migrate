import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, get, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { after, test } from 'node:test';
import { staticFront, staticPaths } from '../deploy/shadcn-ui/static-front.ts';

const servers: Server[] = [];
let dir = '';
after(async () => {
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
	if (dir) await rm(dir, { recursive: true, force: true });
});
const listen = (s: Server) => new Promise<number>((done) => { servers.push(s); s.listen(0, '127.0.0.1', () => done((s.address() as AddressInfo).port)); });
const ask = (port: number, path: string, headers: Record<string, string> = {}) =>
	new Promise<{ status: number; raw: string[]; body: Buffer }>((done, fail) => {
		get({ host: '127.0.0.1', port, path, headers }, (r: IncomingMessage) => {
			const chunks: Buffer[] = [];
			r.on('data', (c: Buffer) => chunks.push(c));
			r.on('end', () => done({ status: r.statusCode ?? 0, raw: r.rawHeaders, body: Buffer.concat(chunks) }));
		}).on('error', fail);
	});
// The headers an answer carries for itself, and the date it was sent.
const own = new Set(['date', 'connection', 'keep-alive']);
const lasting = (raw: string[]) => raw.flatMap((v, i) => (i % 2 === 0 && !own.has(v.toLowerCase()) ? [`${v}: ${raw[i + 1]}`] : []));

// A server that answers a static file compressed and in chunks when asked for gzip, whole with its length otherwise, and
// once `stalled`, answers nothing at all: the old site's server busy rendering.
async function origin(files: Record<string, string>) {
	const seen: string[] = [];
	const state = { stalled: false };
	const port = await listen(
		createServer((req, res) => {
			seen.push(`${req.headers['accept-encoding'] ?? ''} ${req.url}`);
			if (state.stalled) return;
			const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
			const file = files[path];
			if (file === undefined) return void res.writeHead(404, { 'content-type': 'text/html' }).end('missing');
			if (req.headers.range) return void res.writeHead(206, { 'content-range': `bytes 0-0/${file.length}` }).end(file.slice(0, 1));
			const head = { 'cache-control': 'public, max-age=31536000, immutable', 'content-type': 'application/javascript; charset=UTF-8', etag: 'W/"abc"', vary: 'Accept-Encoding' };
			if (String(req.headers['accept-encoding']).includes('gzip')) {
				res.writeHead(200, { ...head, 'content-encoding': 'gzip' });
				const z = gzipSync(file);
				res.write(z.subarray(0, 5));
				res.end(z.subarray(5));
			} else res.writeHead(200, { ...head, 'content-length': Buffer.byteLength(file) }).end(file);
		}),
	);
	return { port, seen, state };
}

test('a static file is answered with the status, headers and bytes the server gave, and once kept, while the server answers nothing', async () => {
	const files = { '/_next/static/chunks/a.js': 'console.log("a")'.repeat(50), '/_next/static/chunks/app/[slug]/page.js': 'page()' };
	const o = await origin(files);
	const paths = Object.keys(files);
	const front = staticFront(`http://127.0.0.1:${o.port}`, paths);
	const port = await listen(front.server);
	const direct = await Promise.all(paths.flatMap((p) => ['gzip, br', ''].map((ae) => ask(o.port, encodeURI(p), ae ? { 'accept-encoding': ae } : {}))));
	assert.equal(await front.warm(paths, 'gzip, br'), 2);
	o.seen.length = 0;
	o.state.stalled = true;
	for (const [i, p] of paths.entries()) {
		const kept = await ask(port, encodeURI(p), { 'accept-encoding': 'gzip, br' });
		assert.equal(kept.status, direct[i * 2]!.status);
		assert.deepEqual(lasting(kept.raw), lasting(direct[i * 2]!.raw), p);
		assert.ok(kept.body.equals(direct[i * 2]!.body), p);
	}
	assert.deepEqual(o.seen, [], 'answered without asking the server');
	o.state.stalled = false;
	// An Accept-Encoding not kept yet is the server's answer, then kept: whole, with its length.
	const plain = await ask(port, encodeURI(paths[0]!));
	assert.deepEqual(lasting(plain.raw), lasting(direct[1]!.raw));
	o.state.stalled = true;
	const again = await ask(port, encodeURI(paths[0]!));
	assert.deepEqual([lasting(again.raw), again.body.toString()], [lasting(direct[1]!.raw), direct[1]!.body.toString()]);
});

test('a range, a query, a conditional request or a path outside the static files goes to the server', async () => {
	const files = { '/_next/static/b.js': 'b()' };
	const o = await origin(files);
	const front = staticFront(`http://127.0.0.1:${o.port}`, Object.keys(files));
	const port = await listen(front.server);
	await front.warm(Object.keys(files), 'gzip');
	o.seen.length = 0;
	assert.equal((await ask(port, '/_next/static/b.js', { 'accept-encoding': 'gzip', range: 'bytes=0-0' })).status, 206);
	await ask(port, '/_next/static/b.js?v=1', { 'accept-encoding': 'gzip' });
	await ask(port, '/_next/static/b.js', { 'accept-encoding': 'gzip', 'if-none-match': 'W/"abc"' });
	assert.equal((await ask(port, '/docs', { 'accept-encoding': 'gzip' })).status, 404);
	assert.deepEqual(o.seen, ['gzip /_next/static/b.js', 'gzip /_next/static/b.js?v=1', 'gzip /_next/static/b.js', 'gzip /docs']);
});

test('the static paths are every file under the folder, at the prefix', async () => {
	dir = await mkdtemp(join(tmpdir(), 'mm-static-'));
	await mkdir(join(dir, 'chunks', 'app', '[slug]'), { recursive: true });
	await writeFile(join(dir, 'chunks', 'a.js'), '');
	await writeFile(join(dir, 'chunks', 'app', '[slug]', 'page.js'), '');
	assert.deepEqual(staticPaths(dir, '/_next/static'), ['/_next/static/chunks/a.js', '/_next/static/chunks/app/[slug]/page.js']);
});
