// One address in front of the old site's server that answers its build's static files (.next/static, served at
// /_next/static) itself, from answers the server gave once at start, and passes every other request through. A single
// `next start` rendering hundreds of pages fetched ahead for three recorded pages at once left the next page's own code
// chunks unanswered for 15 s, though Chrome had sent them: 5 of 64 choices recordings of / failed so (scratch run
// 48965127895). The live site serves these files from a CDN, never behind its renders.
//
// What is answered is what the server answered: its status, its headers in their order but the per-answer ones (date,
// connection, keep-alive, transfer-encoding, set by this server as the old one sets them) and its bytes, kept per
// path and Accept-Encoding. A request this cannot answer as the server would (not GET, a range or a conditional
// request, an Accept-Encoding not seen yet) goes to the server, and the first answer for a new Accept-Encoding is kept.
// Usage: node static-front.ts <port> <origin> <static dir> <url prefix>
import { createServer, request, Agent, type IncomingMessage, type Server } from 'node:http';
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

interface Kept {
	readonly status: number;
	readonly headers: readonly string[];
	readonly body: Buffer;
}

/** Headers each answer carries for itself; Node's server sets them on every answer as `next start` does. */
const OWN = new Set(['date', 'connection', 'keep-alive', 'transfer-encoding']);
/** Headers that ask for less or other than the whole file as stored: the server answers these. */
const ASKS_OTHER = ['range', 'if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since', 'if-range'];

/** The URL path of every file under `dir`, served at `prefix`, not percent-encoded. */
export function staticPaths(dir: string, prefix: string): string[] {
	return readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((e) => e.isFile())
		.map((e) => `${prefix}/${relative(dir, join(e.parentPath, e.name)).split(sep).join('/')}`)
		.sort();
}

const decoded = (path: string): string | undefined => {
	try {
		return decodeURIComponent(path);
	} catch {
		return undefined;
	}
};

export interface StaticFront {
	readonly server: Server;
	/** Asks the server once for each path, with this Accept-Encoding, `width` at a time, and keeps what it answered. */
	readonly warm: (paths: readonly string[], acceptEncoding: string, width?: number) => Promise<number>;
}

export function staticFront(origin: string, paths: readonly string[]): StaticFront {
	const agent = new Agent({ keepAlive: true });
	const target = new URL(origin);
	const ours = new Set(paths);
	const kept = new Map<string, Kept>();
	const keyOf = (path: string, encoding: string | string[] | undefined) => `${path}\n${String(encoding ?? '')}`;

	const keep = (key: string, answer: IncomingMessage, body: Buffer) => {
		if (answer.statusCode !== 200) return;
		const headers: string[] = [];
		for (let i = 0; i < answer.rawHeaders.length; i += 2) if (!OWN.has(answer.rawHeaders[i]!.toLowerCase())) headers.push(answer.rawHeaders[i]!, answer.rawHeaders[i + 1]!);
		kept.set(key, { status: 200, headers, body });
	};

	const pass = (req: IncomingMessage, res: import('node:http').ServerResponse, key: string | undefined) => {
		const out = request({ host: target.hostname, port: target.port, method: req.method, path: req.url, headers: req.headers, agent }, (answer) => {
			res.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
			if (!key) return void answer.pipe(res);
			const chunks: Buffer[] = [];
			answer.on('data', (c: Buffer) => {
				chunks.push(c);
				res.write(c);
			});
			answer.on('end', () => {
				keep(key, answer, Buffer.concat(chunks));
				res.end();
			});
		});
		out.on('error', (error) => {
			if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
			res.end(`static-front: ${error.message}`);
		});
		req.pipe(out);
	};

	const server = createServer((req, res) => {
		const url = new URL(req.url ?? '/', 'http://front');
		const path = decoded(url.pathname);
		const whole = req.method === 'GET' && url.search === '' && path !== undefined && ours.has(path) && !ASKS_OTHER.some((h) => req.headers[h] !== undefined);
		if (!whole) return pass(req, res, undefined);
		const key = keyOf(path!, req.headers['accept-encoding']);
		const hit = kept.get(key);
		if (!hit) {
			if (process.env.SCRATCH_DEBUG) console.error(`static-front: miss ${path} ae=${String(req.headers['accept-encoding'])}`);
			return pass(req, res, key);
		}
		res.writeHead(hit.status, [...hit.headers]);
		// Written, not ended with the body: an answer the server sent in chunks stays chunked, one it sent with a length keeps it.
		res.write(hit.body);
		res.end();
	});

	const warm = async (list: readonly string[], acceptEncoding: string, width = 8): Promise<number> => {
		let next = 0;
		const one = () =>
			new Promise<void>((done) => {
				const path = list[next++]!;
				const out = request({ host: target.hostname, port: target.port, method: 'GET', path: encodeURI(path), headers: { host: target.host, 'accept-encoding': acceptEncoding }, agent }, (answer) => {
					const chunks: Buffer[] = [];
					answer.on('data', (c: Buffer) => chunks.push(c));
					answer.on('end', () => {
						keep(keyOf(path, acceptEncoding), answer, Buffer.concat(chunks));
						done();
					});
					answer.on('error', () => done());
				});
				out.on('error', () => done());
				out.end();
			});
		await Promise.all(
			Array.from({ length: Math.min(width, list.length) }, async () => {
				while (next < list.length) await one();
			}),
		);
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
	// What the recorders' Chromium sends; any other Accept-Encoding is kept on its first request.
	const kept = await front.warm(paths, process.env.STATIC_FRONT_ENCODING ?? 'gzip, deflate, br, zstd');
	console.log(`static-front: kept ${kept} of ${paths.length} files under ${prefix} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
	front.server.listen(Number(port));
}
