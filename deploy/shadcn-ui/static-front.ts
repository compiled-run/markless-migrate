// One address in front of the old site's server that answers its build's static files (.next/static, served at
// /_next/static) itself, with the answers the server gave for them once at start, and relays every other request to the
// server. A single `next start` rendering hundreds of pages fetched ahead for three recorded pages at once left the next
// page's own code chunks unanswered for 15 s, though Chrome had sent them: 5 of 64 choices recordings of / failed so
// (scratch run 48965127895). The live site serves these files from a CDN, never behind its renders.
//
// The browser gets the server's bytes as the server wrote them: a relayed exchange is copied byte for byte both ways
// (each browser connection has its own connection to the server), and a kept answer is the server's raw answer, its Date
// set to now. Read through an HTTP library instead, every relayed answer was framed again in other chunks, and the bytes
// the prefetch recorder counts differed by a few in every recording (scratch run 48967829931). The exchanges are only
// read to know where each ends. A request this cannot answer as the server would (not GET, a query, a range or a
// conditional request, an Accept-Encoding not seen yet) is relayed, and the first answer for a new Accept-Encoding is kept.
// Usage: node static-front.ts <port> <origin> <static dir> <url prefix>
import { readdirSync } from 'node:fs';
import { connect, createServer, type Server, type Socket } from 'node:net';
import { join, relative, sep } from 'node:path';

/** Headers that ask for less or other than the whole file as stored: the server answers these. */
const ASKS_OTHER = ['range', 'if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since', 'if-range'];
const CRLF2 = Buffer.from('\r\n\r\n');

/** The URL path of every file under `dir`, served at `prefix`, not percent-encoded. */
export function staticPaths(dir: string, prefix: string): string[] {
	return readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((e) => e.isFile())
		.map((e) => `${prefix}/${relative(dir, join(e.parentPath, e.name)).split(sep).join('/')}`)
		.sort();
}

interface Head {
	/** Where the head ends, its blank line included. */
	readonly end: number;
	readonly first: string;
	readonly headers: ReadonlyMap<string, string>;
}

/** The message head at the start of `buf`, or undefined while it is not all there. */
function headOf(buf: Buffer): Head | undefined {
	const at = buf.indexOf(CRLF2);
	if (at < 0) return undefined;
	const [first = '', ...lines] = buf.subarray(0, at).toString('latin1').split('\r\n');
	const headers = new Map<string, string>();
	for (const line of lines) {
		const colon = line.indexOf(':');
		if (colon > 0) headers.set(line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim());
	}
	return { end: at + 4, first, headers };
}

/** Where a chunked body that starts at `from` ends (its last chunk and trailers included), or -1 while it is not all there. */
function chunkedEnd(buf: Buffer, from: number): number {
	let at = from;
	for (;;) {
		const line = buf.indexOf('\r\n', at, 'latin1');
		if (line < 0) return -1;
		const size = parseInt(buf.subarray(at, line).toString('latin1').split(';', 1)[0]!.trim(), 16);
		if (!Number.isFinite(size)) return -1;
		if (size === 0) {
			// Trailers, if any, end with an empty line.
			let t = line + 2;
			for (;;) {
				const next = buf.indexOf('\r\n', t, 'latin1');
				if (next < 0) return -1;
				if (next === t) return next + 2;
				t = next + 2;
			}
		}
		at = line + 2 + size + 2;
		if (at > buf.length) return -1;
	}
}

/** Where the message whose head is `head` ends in `buf`: -1 while not all there, Infinity when only the close ends it. */
function messageEnd(buf: Buffer, head: Head, bodiless: boolean): number {
	if (bodiless) return head.end;
	if (head.headers.get('transfer-encoding')?.toLowerCase().includes('chunked')) return chunkedEnd(buf, head.end);
	const length = head.headers.get('content-length');
	if (length !== undefined) return buf.length >= head.end + Number(length) ? head.end + Number(length) : -1;
	return Infinity;
}

/** Where the whole answer at the start of `buf` ends, or -1 while it is not all there (or only the close ends it). */
export function answerEnd(buf: Buffer, bodiless = false): number {
	const head = headOf(buf);
	if (!head) return -1;
	const end = messageEnd(buf, head, bodiless);
	return end === Infinity ? -1 : end;
}

/** The raw answer with its Date set to now: the same length, as an HTTP date always is. */
function dated(raw: Buffer): Buffer {
	const head = raw.indexOf(CRLF2);
	const text = raw.subarray(0, head).toString('latin1');
	const at = text.toLowerCase().indexOf('\r\ndate: ');
	if (at < 0) return raw;
	const from = at + '\r\ndate: '.length;
	const to = text.indexOf('\r\n', from);
	const now = new Date().toUTCString();
	if ((to < 0 ? text.length : to) - from !== now.length) return raw;
	const out = Buffer.from(raw);
	out.write(now, from, 'latin1');
	return out;
}

export interface StaticFront {
	readonly server: Server;
	/** Asks the server once for each path, with this Accept-Encoding, `width` connections at a time, and keeps its raw answers. */
	readonly warm: (paths: readonly string[], acceptEncoding: string, width?: number) => Promise<number>;
}

export function staticFront(origin: string, paths: readonly string[]): StaticFront {
	const target = new URL(origin);
	const port = Number(target.port);
	const ours = new Set(paths);
	const kept = new Map<string, Buffer>();
	const keyOf = (path: string, encoding: string | undefined) => `${path}\n${encoding ?? ''}`;
	const decoded = (path: string): string | undefined => {
		try {
			return decodeURIComponent(path);
		} catch {
			return undefined;
		}
	};

	const server = createServer((client) => {
		let upstream: Socket | undefined;
		let pending = Buffer.alloc(0);
		// The relayed exchange in progress: its request's method, the key its answer is kept under, the answer so far.
		let waiting: { readonly method: string; readonly key: string | undefined; answer: Buffer } | undefined;

		const upstreamSocket = (): Socket => {
			if (upstream) return upstream;
			const s = connect(port, target.hostname);
			s.on('data', (data: Buffer) => {
				if (client.writable) client.write(data);
				if (!waiting) return;
				waiting.answer = Buffer.concat([waiting.answer, data]);
				const head = headOf(waiting.answer);
				if (!head) return;
				const status = Number(head.first.split(' ')[1]);
				// An interim answer (100 Continue) is followed by the real one.
				if (status >= 100 && status < 200 && status !== 101) {
					waiting.answer = waiting.answer.subarray(head.end);
					return;
				}
				const end = messageEnd(waiting.answer, head, waiting.method === 'HEAD' || status === 204 || status === 304);
				if (end < 0 || end === Infinity) return;
				if (waiting.key && status === 200) kept.set(waiting.key, Buffer.from(waiting.answer.subarray(0, end)));
				waiting = undefined;
				next();
			});
			// The server closing its side ends the answer it was writing, if any (one whose length is its close); between
			// answers it only means the next request opens another connection, as the browser would have.
			const gone = () => {
				if (upstream === s) upstream = undefined;
				if (waiting) client.end();
			};
			s.on('end', gone);
			s.on('error', gone);
			upstream = s;
			return s;
		};

		// Takes the next whole request off what the browser sent, while no relayed answer is awaited.
		const next = () => {
			while (!waiting) {
				const head = headOf(pending);
				if (!head) return;
				const [method = '', target = '/'] = head.first.split(' ');
				const end = messageEnd(pending, head, !head.headers.has('content-length') && !head.headers.get('transfer-encoding'));
				if (end < 0 || end === Infinity) return;
				const request = pending.subarray(0, end);
				pending = pending.subarray(end);
				const url = new URL(target, 'http://front');
				const path = decoded(url.pathname);
				const whole = method === 'GET' && url.search === '' && path !== undefined && ours.has(path) && !ASKS_OTHER.some((h) => head.headers.has(h));
				const key = whole ? keyOf(path!, head.headers.get('accept-encoding')) : undefined;
				const hit = key === undefined ? undefined : kept.get(key);
				if (hit) {
					client.write(dated(hit));
					continue;
				}
				waiting = { method, key, answer: Buffer.alloc(0) };
				upstreamSocket().write(request);
			}
		};

		client.on('data', (data: Buffer) => {
			pending = Buffer.concat([pending, data]);
			next();
		});
		client.on('end', () => upstream?.end());
		client.on('error', () => upstream?.destroy());
		client.on('close', () => upstream?.destroy());
	});

	const warm = async (list: readonly string[], acceptEncoding: string, width = 8): Promise<number> => {
		let at = 0;
		const worker = () =>
			new Promise<void>((done) => {
				const s = connect(port, target.hostname);
				let answer = Buffer.alloc(0);
				let path = '';
				const ask = () => {
					if (at >= list.length) return void s.end();
					path = list[at++]!;
					answer = Buffer.alloc(0);
					s.write(`GET ${encodeURI(path)} HTTP/1.1\r\nHost: ${target.host}\r\nAccept-Encoding: ${acceptEncoding}\r\n\r\n`);
				};
				s.on('data', (data: Buffer) => {
					answer = Buffer.concat([answer, data]);
					const head = headOf(answer);
					if (!head) return;
					const end = messageEnd(answer, head, false);
					if (end < 0 || end === Infinity) return;
					if (Number(head.first.split(' ')[1]) === 200) kept.set(keyOf(path, acceptEncoding), Buffer.from(answer.subarray(0, end)));
					ask();
				});
				s.on('connect', ask);
				s.on('close', () => done());
				s.on('error', () => done());
			});
		await Promise.all(Array.from({ length: Math.min(width, list.length) }, worker));
		return [...kept.keys()].filter((k) => k.endsWith(`\n${acceptEncoding}`)).length;
	};

	return { server, warm };
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const [port, origin, dir, prefix] = process.argv.slice(2);
	if (!port || !origin || !dir || prefix === undefined) throw new Error('usage: static-front.ts <port> <origin> <static dir> <url prefix>');
	const paths = staticPaths(dir, prefix);
	const front = staticFront(origin, paths);
	const started = Date.now();
	// What the recorders' Chromium sends (no static file was asked with another in scratch run 48967829931); any other is
	// kept on its first request.
	const kept = await front.warm(paths, process.env.STATIC_FRONT_ENCODING ?? 'gzip, deflate, br, zstd');
	console.log(`static-front: kept ${kept} of ${paths.length} files under ${prefix} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
	front.server.listen(Number(port));
}
