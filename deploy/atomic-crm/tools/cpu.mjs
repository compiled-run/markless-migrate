// Processor time of each page in the local Workers runtime: what the operating system says the app's workerd process used,
// so with the local D1's own work, which Cloudflare does not count as the Worker's. Cold: the first page of a process just
// started (median of COLD starts); warm: the mean of WARM requests after WARMUP others.
//   node deploy/atomic-crm/tools/cpu.mjs [n ...]                each n a runner of cloudflare-local.sh; the pages are shared out
//   node deploy/atomic-crm/tools/cpu.mjs --top <page> [n]       where the time goes, by the runtime's profiler. It slows the
//                                                                page down several times: read the shares, not the milliseconds.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const LOCAL = join(dirname(fileURLToPath(import.meta.url)), '../cloudflare-local.sh');
const args = process.argv.slice(2);
const top = args[0] === '--top' ? args.splice(0, 2)[1] : undefined;
const runners = args.length ? args.map(Number) : [0];
const COLD = 3;
const WARMUP = 15;
const WARM = 20;
const PAGES = ['/login', '/', '/contacts', '/contacts?perPage=100', '/contacts/319/show', '/contacts/319', '/contacts/create', '/companies', '/companies/52/show', '/companies/52', '/deals', '/deals/30/show', '/deals/create', '/sales', '/settings', '/profile', '/changelog', 'POST /api/auth/login'];
const auth = `Basic ${btoa('x:local')}`;

async function profiler(port) {
	let socket;
	for (let attempt = 1; ; attempt++) {
		try {
			const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
			socket = new WebSocket(targets[0].webSocketDebuggerUrl, { headers: { origin: 'http://localhost' } });
			await new Promise((ok, no) => ((socket.onopen = ok), (socket.onerror = (e) => no(new Error(e.message || 'no profiler')))));
			break;
		} catch (error) {
			if (attempt === 40) throw error;
			await new Promise((ok) => setTimeout(ok, 100));
		}
	}
	let id = 0;
	const waiting = new Map();
	socket.onmessage = (event) => {
		const message = JSON.parse(event.data);
		waiting.get(message.id)?.(message);
	};
	const send = (method, params = {}) => new Promise((ok, no) => {
		const n = ++id;
		const late = setTimeout(() => no(new Error(`${method}: no answer in 10 s`)), 10_000);
		waiting.set(n, (m) => (clearTimeout(late), m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
		socket.send(JSON.stringify({ id: n, method, params }));
	});
	await send('Profiler.enable');
	await send('Profiler.setSamplingInterval', { interval: 100 });
	return { send, close: () => socket.close() };
}

/** Milliseconds busy, and the time of each function by itself. */
function busy(profile) {
	const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
	const own = new Map();
	let total = 0;
	profile.samples.forEach((sample, i) => {
		const { callFrame } = nodes.get(sample);
		if (callFrame.functionName === '(idle)' || callFrame.functionName === '(program)') return;
		const ms = (profile.timeDeltas[i + 1] ?? 0) / 1000;
		total += ms;
		const name = `${callFrame.functionName || '(anonymous)'} ${callFrame.url.split('/').slice(-2).join('/')}:${callFrame.lineNumber + 1}`;
		own.set(name, (own.get(name) ?? 0) + ms);
	});
	return { total, own };
}

const restart = (n) => new Promise((ok, no) => spawn('bash', [LOCAL, 'restart', String(n)], { stdio: 'ignore' }).on('exit', (code) => (code ? no(new Error(`runner ${n} did not start: cloudflare-local.sh start ${n} first`)) : ok())));

const clock = spawn('python3', [join(dirname(fileURLToPath(import.meta.url)), 'cpu-time.py')], { stdio: ['pipe', 'pipe', 'inherit'] });
const answers = createInterface({ input: clock.stdout })[Symbol.asyncIterator]();
let turn = Promise.resolve();
const cpu = (pid) => (turn = turn.then(async () => (clock.stdin.write(`${pid}\n`), Number((await answers.next()).value) / 1e6)));
/** The app's workerd: wrangler runs two, and the one that listens on the port only passes requests on. */
function workerd(n) {
	const parent = readFileSync(join(process.env.DATA ?? join(process.env.HOME, '.mm-pg/atomic-crm-cf'), `run-${n}/pid`), 'utf8').trim();
	const found = execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').map((l) => l.trim().split(/\s+/)).filter((l) => l[1] === parent && /\/workerd$/.test(l[2]) && !l.join(' ').includes(`127.0.0.1:${47380 + n} `));
	if (found.length !== 1) throw new Error(`runner ${n}: ${found.length} app processes`);
	return found[0][0];
}
const settle = () => new Promise((ok) => setTimeout(ok, 60));
const middle = (list) => [...list].sort((x, y) => x - y)[list.length >> 1];

function asker(n, page) {
	const base = `http://127.0.0.1:${47380 + n}`;
	const init = page.startsWith('POST') ? { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify({ email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' }) } : { headers: { authorization: auth, cookie: `${SESSION.get(n)}; atomic_mobile=0; atomic_zone=UTC` } };
	return async () => {
		const res = await fetch(base + page.replace('POST ', ''), { redirect: 'manual', signal: AbortSignal.timeout(15_000), ...init });
		return { status: res.status, bytes: (await res.arrayBuffer()).byteLength, d1: Number(res.headers.get('x-d1-ms')) };
	};
}

async function measure(n, page) {
	const ask = asker(n, page);
	const cold = [];
	let pid, first;
	for (let i = 0; i < COLD; i++) {
		await restart(n);
		pid = workerd(n);
		await settle();
		const before = await cpu(pid);
		first = await ask();
		await settle();
		cold.push((await cpu(pid)) - before);
	}
	const second = await cpu(pid);
	await ask();
	await settle();
	const after = await cpu(pid);
	for (let i = 0; i < WARMUP; i++) await ask();
	await settle();
	const before = await cpu(pid);
	let d1 = 0;
	for (let i = 0; i < WARM; i++) d1 += (await ask()).d1 / WARM;
	await settle();
	return { d1warm: d1, page, ...first, cold: middle(cold), worst: Math.max(...cold), second: after - second, warm: ((await cpu(pid)) - before) / WARM };
}

/** Whose code a function of the build is, by the file it stands in. */
const kinds = new Map();
function partOf(n, name) {
	const file = / (.*):\d+$/.exec(name)?.[1] ?? '';
	if (name.startsWith('(garbage')) return 'garbage collection';
	if (!file) return 'the runtime itself (compiling, Intl, streams)';
	if (/internal/.test(file)) return 'Cloudflare\'s own JavaScript (the D1 client, Node compatibility)';
	if (file.includes('router+')) return 'Markless router (documents, state written into them)';
	if (file.startsWith('_libs')) return `library ${file.slice(6)}`;
	if (!kinds.has(file)) {
		const text = file.startsWith('_ssr/') ? readFileSync(join(process.env.DATA ?? join(process.env.HOME, '.mm-pg/atomic-crm-cf'), `run-${n}/output/server`, file), 'utf8') : '';
		kinds.set(file, /function marklessSsrComposedView\b/.test(text) ? 'Markless server rendering' : /d1_version/.test(text) ? 'the port\'s server code (queries, rows)' : 'the port\'s pages and components');
	}
	return kinds.get(file);
}

async function shares(n, page) {
	const ask = asker(n, page);
	await restart(n);
	const p = await profiler(47480 + n);
	for (const kind of ['cold', 'warm']) {
		if (kind === 'warm') for (let i = 0; i < WARMUP; i++) await ask();
		await p.send('Profiler.start');
		for (let i = 0; i < (kind === 'warm' ? 5 : 1); i++) await ask();
		const { total, own } = busy((await p.send('Profiler.stop')).profile);
		const parts = new Map();
		for (const [name, ms] of own) parts.set(partOf(n, name), (parts.get(partOf(n, name)) ?? 0) + ms);
		console.log(`\n${page} ${kind}, share of the time by part:`);
		for (const [part, ms] of [...parts].sort((x, y) => y[1] - x[1])) console.log(`${((100 * ms) / total).toFixed(1).padStart(6)} %  ${part}`);
		console.log(`\n${page} ${kind}, share of the time by function:`);
		for (const [name, ms] of [...own].sort((x, y) => y[1] - x[1]).slice(0, 30)) console.log(`${((100 * ms) / total).toFixed(1).padStart(6)} %  ${name}`);
	}
	p.close();
}

// One session a runner, kept in its database across restarts.
const SESSION = new Map();
await Promise.all(runners.map(restart));
for (const n of runners) {
	const res = await fetch(`http://127.0.0.1:${47380 + n}/api/auth/login`, { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify({ email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' }) });
	SESSION.set(n, res.headers.get('set-cookie').split(';')[0]);
}
if (top) await shares(runners[0], top);
else {
	const queue = [...PAGES];
	const done = [];
	await Promise.all(runners.map(async (n) => {
		for (let page; (page = queue.shift()); ) done.push(await measure(n, page));
	}));
	done.sort((x, y) => y.cold - x.cold);
	console.log('page                     status     bytes  cold ms  (worst)  second    warm  of it D1');
	for (const d of done) console.log(`${d.page.padEnd(24)} ${d.status} ${String(d.bytes).padStart(11)} ${d.cold.toFixed(1).padStart(8)} ${d.worst.toFixed(1).padStart(8)} ${d.second.toFixed(1).padStart(7)} ${d.warm.toFixed(1).padStart(7)} ${d.d1warm.toFixed(1).padStart(9)}`);
}
process.exit(0);
