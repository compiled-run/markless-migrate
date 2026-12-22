// The network between the browser and every server: one process, one HTTPS (HTTP/2) port per version, the same code for all.
// It adds the delay and the bandwidth limit, counts requests and bytes, and notes when each server answered. Run by servers.mjs.
//
// The original's two analytics scripts are left out of the port, so they are answered here at once and not counted; so are the
// font addresses its inlined styles get wrong (they answer 404). Both favour the original.
//
// Model: a request reaches the server after rtt/2 plus its upload time; a new connection first costs 2 x rtt (TCP and TLS 1.3);
// answers share one downlink, 4 KB at a time in turn between requests, and arrive rtt/2 after they were sent.
// On a network with `urgentFirst` the most urgent answers go first instead, by the browser's own `priority` header, as some servers and CDNs do.
// Not modelled: TCP slow start, packet loss.
import http from 'node:http';
import http2 from 'node:http2';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const { versions, networks, work } = JSON.parse(process.argv[2]);
const now = () => performance.timeOrigin + performance.now();
const PIECE = 4096;
const urgency = (header) => Number(/u=(\d)/.exec(header ?? '')?.[1] ?? 3);
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-connection', 'http2-settings', 'host']);
const headerBytes = (raw) => { let n = 0; for (let i = 0; i < raw.length; i += 2) n += String(raw[i]).length + String(raw[i + 1]).length + 4; return n; };

/** One direction of the shared line. */
class Link {
	constructor(rate, latency, urgentFirst = false) {
		this.urgentFirst = urgentFirst;
		this.bytesPerMs = rate ? rate / 8 : Infinity; // kbit/s -> bytes per ms
		this.latency = latency;
		this.free = 0;
		this.queues = [];
		this.arriving = [];
		this.sending = null;
		this.closed = false;
	}
	send(queue, size, deliver) {
		if (this.closed) return;
		if (!queue.items.length && !queue.listed) this.queues.push(queue), (queue.listed = true);
		queue.items.push({ size, deliver });
		this.pump();
	}
	pump() {
		if (this.sending || this.closed) return;
		while (this.queues.length) {
			const t = now();
			if (this.free > t + 1) {
				this.sending = setTimeout(() => ((this.sending = null), this.pump()), this.free - t);
				return;
			}
			let first = 0;
			if (this.urgentFirst) this.queues.forEach((q, i) => { if ((q.urgency ?? 3) < (this.queues[first].urgency ?? 3)) first = i; });
			const [queue] = this.queues.splice(first, 1);
			const item = queue.items.shift();
			if (queue.items.length) this.queues.push(queue);
			else queue.listed = false;
			if (!item) continue;
			this.free = Math.max(this.free, t) + item.size / this.bytesPerMs;
			this.arriving.push({ at: this.free + this.latency, deliver: item.deliver });
			if (this.arriving.length === 1) this.arrive();
		}
	}
	arrive() {
		while (this.arriving.length && !this.closed) {
			const wait = this.arriving[0].at - now();
			if (wait > 0.5) return void setTimeout(() => this.arrive(), wait);
			this.arriving.shift().deliver();
		}
	}
	close() {
		this.closed = true;
		clearTimeout(this.sending);
	}
}

function serve(version) {
	const state = { network: networks.none, entries: [], active: 0, last: now(), up: null, down: null };
	// Idle connections are dropped before the servers do it themselves after 5 s, or a request could meet a closing one.
	const agent = new http.Agent({ keepAlive: true, maxSockets: 64, timeout: 3000 });
	const reset = (network) => {
		state.up?.close(), state.down?.close();
		state.network = networks[network];
		state.entries = [];
		state.active = 0;
		state.last = now();
		state.up = new Link(state.network.up, state.network.rtt / 2);
		state.down = new Link(state.network.down, state.network.rtt / 2, state.network.urgentFirst);
	};
	reset('none');

	const server = http2.createSecureServer({ key: readFileSync(path.join(work, 'key.pem')), cert: readFileSync(path.join(work, 'cert.pem')), allowHTTP1: true });
	const opened = new WeakMap();
	server.on('session', (session) => { opened.set(session, now()); session.on('error', () => {}); });
	server.on('secureConnection', (socket) => { opened.set(socket, now()); socket.on('error', () => {}); });
	server.on('request', async (req, res) => {
		if (/^\/(insights|_vercel)\/|^(?!\/_next\/).*\/media\/[^/]+\.woff2$/.test(req.url)) return void (req.resume(), res.writeHead(404), res.end());
		const at = now();
		const { entries, up, down, network } = state;
		const mine = () => state.entries === entries;
		const entry = { method: req.method, url: req.url, at, purpose: req.headers['sec-purpose'] ?? req.headers.purpose ?? '', dest: req.headers['sec-fetch-dest'] ?? '', up: 0, down: 0, pieces: [], headers: req.headers, protocol: req.httpVersion };
		entries.push(entry);
		state.active++;
		let over = false;
		const finish = (how) => {
			if (over) return;
			over = true;
			entry.doneAt = now();
			if (how) entry.ended = how;
			if (mine()) state.active--, (state.last = now());
		};
		let upstream;
		res.on('error', () => {});
		res.on('close', () => { if (!over) finish('aborted'), upstream?.destroy(); });
		const body = [];
		try { for await (const chunk of req) body.push(chunk); } catch { return finish('aborted'); }
		const payload = Buffer.concat(body);
		entry.up = headerBytes(req.rawHeaders) + payload.length;
		const connectedAt = (opened.get(req.stream?.session ?? req.socket) ?? 0) + 2 * network.rtt;
		const forward = () => {
			if (over) return;
			const headers = { host: req.headers[':authority'] ?? req.headers.host, 'x-forwarded-proto': 'https' };
			for (const [name, value] of Object.entries(req.headers)) if (!name.startsWith(':') && !HOP.has(name)) headers[name] = value;
			entry.serverAskedAt = now();
			upstream = http.request({ port: version.serverPort, host: '127.0.0.1', method: req.method, path: req.url, headers, agent }, (answer) => {
				entry.answeredAt = now();
				entry.status = answer.statusCode;
				const queue = { items: [], urgency: urgency(req.headers.priority) };
				const count = (n) => { entry.down += n; entry.pieces.push([now(), n]); state.last = now(); };
				const head = {};
				for (const [name, value] of Object.entries(answer.headers)) if (!HOP.has(name)) head[name] = value;
				const headSize = headerBytes(answer.rawHeaders);
				down.send(queue, headSize, () => { count(headSize); if (!res.destroyed) res.writeHead(answer.statusCode, head), res.flushHeaders?.(); });
				answer.on('data', (chunk) => {
					for (let i = 0; i < chunk.length; i += PIECE) {
						const piece = chunk.subarray(i, i + PIECE);
						down.send(queue, piece.length, () => { count(piece.length); if (!res.destroyed) res.write(piece); });
					}
				});
				answer.on('end', () => { entry.serverDoneAt = now(); down.send(queue, 0, () => { finish(); res.end(); }); });
				answer.on('error', () => finish('server error'));
			});
			upstream.on('error', (error) => { if (!over) finish(`server error: ${error.message}`), res.destroy?.(); });
			upstream.end(payload);
		};
		const wait = Math.max(0, connectedAt - now());
		if (wait) setTimeout(() => up.send({ items: [] }, entry.up, forward), wait);
		else up.send({ items: [] }, entry.up, forward);
	});
	server.listen(version.proxyPort, 'localhost');
	return { reset, state };
}

const byName = Object.fromEntries(versions.map((version) => [version.name, serve(version)]));
process.on('message', ({ id, command, version, network }) => {
	const { reset, state } = byName[version] ?? {};
	let answer = true;
	if (command === 'begin') reset(network);
	else if (command === 'quiet') answer = { active: state.active, for: now() - state.last };
	else if (command === 'end') answer = state.entries, reset('none');
	process.send({ id, answer });
});
process.on('disconnect', () => process.exit());
process.send({ ready: true });
