import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { connect, type AddressInfo, type Server as NetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { after, test } from 'node:test';
import { answerEnd, staticFront, staticPaths } from '../deploy/shadcn-ui/static-front.ts';

const servers: (Server | NetServer)[] = [];
let dir = '';
after(async () => {
	for (const s of servers) {
		if ('closeAllConnections' in s) s.closeAllConnections();
		s.close();
	}
	if (dir) await rm(dir, { recursive: true, force: true });
});
const listen = (s: Server | NetServer) => new Promise<number>((done) => { servers.push(s); s.listen(0, '127.0.0.1', () => done((s.address() as AddressInfo).port)); });

/** The raw answers to these raw requests, sent one after another on one connection. */
const exchange = (port: number, requests: readonly string[]) =>
	new Promise<Buffer[]>((done, fail) => {
		const s = connect(port, '127.0.0.1');
		const answers: Buffer[] = [];
		let buf = Buffer.alloc(0);
		const ask = () => (answers.length < requests.length ? s.write(requests[answers.length]!) : (s.end(), done(answers)));
		s.on('connect', ask);
		s.on('data', (d: Buffer) => {
			buf = Buffer.concat([buf, d]);
			const end = answerEnd(buf, requests[answers.length]!.startsWith('HEAD '));
			if (end < 0) return;
			answers.push(buf.subarray(0, end));
			buf = buf.subarray(end);
			ask();
		});
		s.on('error', fail);
	});
const get = (path: string, headers = '') => `GET ${path} HTTP/1.1\r\nHost: front\r\n${headers}\r\n`;
// The date each answer is sent at; everything else, framing included, is compared byte for byte.
const undated = (b: Buffer) => {
	const text = b.toString('latin1');
	const at = text.indexOf('\r\nDate: ');
	return at < 0 ? text : text.slice(0, at) + text.slice(text.indexOf('\r\n', at + 2));
};

// A server that answers a static file compressed and in several chunks when asked for gzip, whole with its length
// otherwise, a page in chunks, and once `stalled`, nothing at all: the old site's server busy rendering.
async function origin(files: Record<string, string>) {
	const seen: string[] = [];
	const state = { stalled: false };
	const port = await listen(
		createServer((req, res) => {
			seen.push(`${req.headers['accept-encoding'] ?? ''} ${req.url}`);
			if (state.stalled) return;
			const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
			const file = files[path];
			if (req.headers.range) return void res.writeHead(206, { 'content-range': 'bytes 0-0/9' }).end('x');
			if (file === undefined) {
				res.writeHead(200, { 'content-type': 'text/html' });
				res.write('<p>');
				setTimeout(() => res.end('page</p>'), 5);
				return;
			}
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

test('a static file is answered with the bytes the server wrote, framing and headers included, while the server answers nothing', async () => {
	const files = { '/_next/static/chunks/a.js': 'console.log("a")'.repeat(50), '/_next/static/chunks/app/[slug]/page.js': 'page()' };
	const o = await origin(files);
	const paths = Object.keys(files);
	const front = staticFront(`http://127.0.0.1:${o.port}`, paths);
	const port = await listen(front.server);
	const asks = paths.map((p) => get(encodeURI(p), 'Accept-Encoding: gzip, br\r\n'));
	const direct = await exchange(o.port, asks);
	assert.equal(await front.warm(paths, 'gzip, br'), 2);
	o.seen.length = 0;
	o.state.stalled = true;
	const kept = await exchange(port, asks);
	assert.deepEqual(kept.map(undated), direct.map(undated));
	assert.ok(direct[0]!.toString('latin1').includes('Transfer-Encoding: chunked'), 'the server wrote it in chunks');
	assert.deepEqual(o.seen, [], 'answered without asking the server');
});

test('every other exchange is relayed byte for byte, and an Accept-Encoding not kept yet is kept from the first answer', async () => {
	const files = { '/_next/static/b.js': 'b()' };
	const o = await origin(files);
	const front = staticFront(`http://127.0.0.1:${o.port}`, Object.keys(files));
	const port = await listen(front.server);
	await front.warm(Object.keys(files), 'gzip');
	const asks = [
		get('/docs', 'Accept-Encoding: gzip\r\n'),
		get('/_next/static/b.js', 'Accept-Encoding: gzip\r\nRange: bytes=0-0\r\n'),
		get('/_next/static/b.js?v=1', 'Accept-Encoding: gzip\r\n'),
		get('/_next/static/b.js', 'Accept-Encoding: gzip\r\nIf-None-Match: W/"abc"\r\n'),
		'POST /docs HTTP/1.1\r\nHost: front\r\nContent-Length: 3\r\n\r\nabc',
		'HEAD /_next/static/b.js HTTP/1.1\r\nHost: front\r\nAccept-Encoding: gzip\r\n\r\n',
		get('/_next/static/b.js'),
	];
	const direct = await exchange(o.port, asks);
	o.seen.length = 0;
	const relayed = await exchange(port, asks);
	assert.deepEqual(relayed.map(undated), direct.map(undated));
	assert.deepEqual(o.seen, ['gzip /docs', 'gzip /_next/static/b.js', 'gzip /_next/static/b.js?v=1', 'gzip /_next/static/b.js', ' /docs', 'gzip /_next/static/b.js', ' /_next/static/b.js']);
	o.state.stalled = true;
	assert.deepEqual((await exchange(port, [get('/_next/static/b.js')])).map(undated), [undated(direct[6]!)], 'kept from its first answer');
});

test('the static paths are every file under the folder, at the prefix', async () => {
	dir = await mkdtemp(join(tmpdir(), 'mm-static-'));
	await mkdir(join(dir, 'chunks', 'app', '[slug]'), { recursive: true });
	await writeFile(join(dir, 'chunks', 'a.js'), '');
	await writeFile(join(dir, 'chunks', 'app', '[slug]', 'page.js'), '');
	assert.deepEqual(staticPaths(dir, '/_next/static'), ['/_next/static/chunks/a.js', '/_next/static/chunks/app/[slug]/page.js']);
});
