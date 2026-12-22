#!/usr/bin/env node
// run.mjs <profile> [--reps=N] [--max-busy=0.3] [--wait=20] [--slice=60] [--minutes=N] [--seed=N] [--only=text] [--versions=a,b] [--out=name]
// Measures one profile of config.mjs. Raw samples go to results/raw/<out>.jsonl as they are made; run again with the same --out to go on.
import { X509Certificate, createHash } from 'node:crypto';
import { existsSync, mkdirSync, appendFileSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import * as playwright from 'playwright';
import { execFileSync } from 'node:child_process';
import { HOLD, HOVER, HERE, NETWORKS, PROFILES, REPO, RESULTS, VIEWPORT, VERSIONS, WORK, cellId } from './config.mjs';
import { journey, warmPages } from './journeys.mjs';
import { startServers } from './servers.mjs';

const { values: flags, positionals } = parseArgs({
	allowPositionals: true,
	options: { reps: { type: 'string' }, 'max-busy': { type: 'string', default: '0.3' }, wait: { type: 'string', default: '5' }, slice: { type: 'string', default: '60' }, minutes: { type: 'string' }, seed: { type: 'string' }, only: { type: 'string' }, out: { type: 'string' }, versions: { type: 'string' } },
});
const profile = positionals[0] ?? 'smoke';
if (!PROFILES[profile]) throw new Error(`no profile ${profile}: ${Object.keys(PROFILES).join(', ')}`);
const out = flags.out ?? profile;
const rawFile = path.join(RESULTS, 'raw', `${out}.jsonl`);
mkdirSync(path.dirname(rawFile), { recursive: true });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const save = (record) => appendFileSync(rawFile, JSON.stringify(record) + '\n');
const earlier = existsSync(rawFile) ? readFileSync(rawFile, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
const git = (...args) => execFileSync('git', args, { cwd: HERE, encoding: 'utf8' }).trim();
const versionsBuilt = { originalCommit: 'cc38b9983aa2b80f71c8a50e6440cca83deebc6e', portCommit: git('rev-parse', 'HEAD'), portTree: git('rev-parse', 'HEAD:examples/nextfaster-markless'), markless: '0.25.0 from origin/integration/ready 9ed31dbe8' };
for (const run of earlier) if (run.kind === 'run' && run.built.portTree !== versionsBuilt.portTree) throw new Error(`${rawFile} was measured on another build of the port; choose another --out`);

// One measuring run on a machine at a time.
const lock = path.join(os.tmpdir(), 'epic-navigation-bench.lock');
if (existsSync(lock)) {
	const pid = Number(readFileSync(lock, 'utf8'));
	let alive = true;
	try { process.kill(pid, 0); } catch { alive = false; }
	if (alive) throw new Error(`another measurement is running (process ${pid})`);
	unlinkSync(lock);
}
writeFileSync(lock, String(process.pid), { flag: 'wx' });
process.on('exit', () => { try { unlinkSync(lock); } catch {} });

/** Small seeded generator, so the order can be made again. */
const seed = Number(flags.seed ?? earlier.find((r) => r.kind === 'run')?.seed ?? Date.now() % 2 ** 31);
const random = ((a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; })(seed);
const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Every repetition goes through all cells in a new random order, and through the versions of a cell one right after the other in a new random order.
const groups = PROFILES[profile]();
const plan = [];
for (let rep = 0; rep < Math.max(...groups.map((g) => Number(flags.reps ?? g.reps))); rep++) {
	const cells = groups.flatMap((g) => (rep < Number(flags.reps ?? g.reps) ? g.cells : []));
	for (const cell of shuffle(cells)) for (const version of shuffle(cell.versions.filter((v) => !flags.versions || flags.versions.split(',').includes(v)))) plan.push({ ...cell, versions: undefined, id: cellId(cell), version, rep });
}
const done = new Set(earlier.filter((r) => r.kind === 'sample').map((r) => `${r.id}|${r.version}|${r.rep}`));
const todo = plan.filter((s) => !done.has(`${s.id}|${s.version}|${s.rep}`) && (!flags.only || s.id.includes(flags.only)));

const busy = async (ms) => {
	const read = () => os.cpus().reduce(([idle, all], { times }) => [idle + times.idle, all + Object.values(times).reduce((a, b) => a + b)], [0, 0]);
	const [idle0, all0] = read();
	await sleep(ms);
	const [idle1, all1] = read();
	return +(1 - (idle1 - idle0) / (all1 - all0)).toFixed(3);
};

const names = [...new Set(todo.map((s) => s.version))];
const { ask, stop } = await startServers(names);
const base = Object.fromEntries(VERSIONS.map((v) => [v.name, `https://localhost:${v.proxyPort}`]));
const browsers = {};
// Chromium is told to trust this one certificate. With certificate errors merely ignored it keeps nothing in its cache, and every page
// fetched ahead by <link rel="prefetch"> (React Router's way) would be thrown away and fetched again.
const spki = createHash('sha256').update(new X509Certificate(readFileSync(path.join(WORK, 'cert.pem'))).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
const launch = async (name) => (browsers[name] ??= await playwright[name].launch({ handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false, ...(name === 'chromium' && { channel: 'chromium', args: [`--ignore-certificate-errors-spki-list=${spki}`] }) }));
const newContext = (browser, name, options) => browser.newContext({ viewport: VIEWPORT, ...(name === 'chromium' ? {} : { ignoreHTTPSErrors: true }), ...options });
const closeBrowsers = async () => { for (const name of Object.keys(browsers)) await browsers[name].close(), delete browsers[name]; };
let stopping = false;
process.on('SIGINT', () => (stopping = true));
process.on('SIGTERM', () => (stopping = true));

/** How evenly Chromium draws on an empty page, ms between frames. Over about 17 the machine, not a version, decides the numbers. */
async function framePace() {
	const page = await (await launch('chromium')).newPage();
	const gaps = await page.evaluate(() => new Promise((ok) => { const times = []; const tick = (t) => (times.push(t) < 41 ? requestAnimationFrame(tick) : ok(times.slice(1).map((n, i) => n - times[i]).sort((a, b) => a - b))); requestAnimationFrame(tick); }));
	await page.close();
	return { median: +gaps[20].toFixed(1), p90: +gaps[36].toFixed(1) };
}
const evenFrames = ({ p90 }) => p90 < 25;

/** Opens every page of every journey once, so no sample pays for a cold server. */
async function warmUp() {
	const browser = await launch('chromium');
	const reps = Math.max(...todo.map((s) => s.rep)) + 1;
	await Promise.all(names.map(async (version) => {
		await ask('begin', version, 'none');
		const context = await newContext(browser, 'chromium');
		const queue = warmPages(reps);
		await Promise.all(Array.from({ length: 3 }, async () => {
			const page = await context.newPage();
			for (let path; (path = queue.shift()); ) await page.goto(base[version] + path, { waitUntil: 'networkidle' });
		}));
		await context.close();
	}));
}

async function sample(spec) {
	const { steps, cart } = journey(spec.journey, spec.rep);
	const network = NETWORKS[spec.network];
	const limit = network.down && network.down < 1000 ? 90_000 : 30_000;
	const browser = await launch('chromium');
	await ask('begin', spec.version, spec.network);
	const context = await newContext(browser, 'chromium');
	if (cart) await context.addCookies([{ name: 'cart', value: encodeURIComponent(JSON.stringify([{ productSlug: cart, quantity: 1 }])), url: base[spec.version], httpOnly: true, secure: true, sameSite: 'Strict' }]);
	const result = { kind: 'sample', ...spec, at: new Date().toISOString() };
	try {
		const painted = [];
		const waiters = new Map();
		await context.exposeBinding('__benchPainted', (_, message) => { painted[message.step] ??= message; waiters.get(message.step)?.(message); });
		const whenPainted = (step) => painted[step] ?? Promise.race([new Promise((ok) => waiters.set(step, ok)), sleep(limit).then(() => null)]);
		await context.addInitScript(`(${readFileSync(path.join(HERE, 'probe.js'), 'utf8').replace(/^(\/\/.*\n)+/, '').trim()})(${JSON.stringify({ steps, mark: true })})`);
		const page = await context.newPage();
		const errors = [];
		page.on('pageerror', (error) => errors.push(String(error.message).slice(0, 200)));
		const cdp = await context.newCDPSession(page);
		await cdp?.send('Performance.enable');
		if (spec.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: spec.cpu });
		page.goto(base[spec.version] + steps[0].path, { waitUntil: 'commit' }).catch(() => {});
		const first = await whenPainted(0);
		if (!first) throw new Error('the first page never showed its heading');

		{
			let before = first;
			for (let i = 1; i < steps.length; i++) {
				const step = steps[i];
				if (spec.delay) await sleep(spec.delay);
				if (step.type) {
					// Found by its place, as a person does; then one letter.
					await page.locator('header input').click();
					await page.keyboard.press(step.type);
				} else {
					// Pressed at once: where the link was when the page was painted, so nothing is asked of a busy page first.
					const spot = spec.delay ? await page.evaluate((href) => window.__bench.spot(href), step) : before.next;
					if (!spot) throw new Error(`nothing to press for ${step.href ?? step.button}`);
					await page.mouse.move(spot.x, spot.y);
					if (spec.hover) await sleep(HOVER);
					await page.mouse.down();
					if (HOLD) await sleep(HOLD);
					await page.mouse.up();
				}
				before = await whenPainted(i);
				if (!before) break;
			}
		}
		// Until nothing has moved on the line for half a second (at most 15 s): late requests count, and so does a wrong page that shows up late.
		const settleBy = performance.now() + 15_000;
		for (let quiet; performance.now() < settleBy; await sleep(50)) if ((quiet = await ask('quiet', spec.version)).active === 0 && quiet.for > 500 + network.rtt) break;
		const last = steps.at(-1);
		// Two more frames: Chromium may hold back its report of a frame until the next one.
		if (cdp) await page.evaluate(() => new Promise((ok) => { const dot = document.createElement('b'); dot.style.cssText = 'position:fixed;width:1px;height:1px;background:#888'; document.documentElement.append(dot); requestAnimationFrame(() => { dot.style.background = '#999'; requestAnimationFrame(() => { dot.remove(); setTimeout(ok, 50); }); }); }));
		const end = await page.evaluate(({ selector, text, starts }) => {
			const found = [...document.querySelectorAll(selector)].map((node) => node.textContent.replace(/\s+/g, ' ').trim());
			return { path: location.pathname, right: found.some((said) => (starts ? said.toLowerCase().startsWith(starts) : said === text)), found: found.slice(0, 3), shifts: window.__bench.shifts, rendered: window.__bench.rendered };
		}, last);
		const metrics = cdp && Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
		const requests = await ask('end', spec.version);
		result.right = end.right && (!last.path || end.path === last.path);
		if (!result.right) result.shown = { path: end.path, found: end.found };
		result.steps = steps.map((_, i) => i).map((i) => {
			const paint = painted[i];
			if (!paint) return { step: i, failed: 'never painted' };
			const screen = end.rendered.find(([name]) => name === `step${i}`)?.[1];
			const early = requests.filter((r) => r.at <= paint.pressAt);
			return {
				step: i,
				// Chromium says itself when the frame reached the screen; the others, and Chromium should it stay silent, are timed right after the frame's own work.
				ms: +((screen ?? paint.paintedAt) - paint.pressAt).toFixed(2),
				frameMs: +(paint.paintedAt - paint.pressAt).toFixed(2),
				...(screen === undefined && (i > 0 || steps.length === 1) && { noScreenTime: true }),
				domMs: +(paint.domAt - paint.pressAt).toFixed(2),
				newDocument: i > 0 && paint.documentStart >= paint.pressAt,
				shift: +end.shifts.filter(([t]) => t >= paint.pressAt).reduce((sum, [, v]) => sum + v, 0).toFixed(4),
				requestsBefore: early.length,
				bytesBefore: early.reduce((sum, r) => sum + r.up + r.pieces.filter(([t]) => t <= paint.pressAt).reduce((n, [, size]) => n + size, 0), 0),
			};
		});
		if (errors.length) result.pageErrors = errors;
		result.requests = requests.length;
		result.bytes = requests.reduce((sum, r) => sum + r.up + r.down, 0);
		result.aborted = requests.filter((r) => r.ended).length;
		result.serverErrors = requests.filter((r) => r.status >= 400 || r.ended?.startsWith('server')).length;
		if (metrics) Object.assign(result, { scriptMs: +(metrics.ScriptDuration * 1000).toFixed(1), taskMs: +(metrics.TaskDuration * 1000).toFixed(1) });
		if (process.env.BENCH_TRACE) result.trace = requests.map((r) => [Math.round(r.at - first.pressAt), Math.round((r.answeredAt ?? 0) - r.at), r.method, r.url, r.status, r.down, r.purpose, r.dest, r.ended ?? '', r.protocol]);
	} catch (error) {
		result.failed = String(error.message ?? error).split('\n')[0];
		await ask('end', spec.version);
	} finally {
		await context.close().catch(() => {});
	}
	return result;
}

const started = Date.now();
try {
	console.log(`[run] ${profile}: ${todo.length} samples to take (${plan.length} in the plan), seed ${seed}, raw data in ${path.relative(process.cwd(), rawFile)}`);
	await warmUp();
	const browserVersions = {};
	for (const name of ['chromium']) browserVersions[name] = (await launch(name)).version();
	save({ kind: 'run', at: new Date().toISOString(), profile, seed, flags, hold: HOLD, built: versionsBuilt, machine: { model: os.cpus()[0].model, cores: os.cpus().length, memoryGb: Math.round(os.totalmem() / 2 ** 30), system: `${os.type()} ${os.release()}`, node: process.version }, browsers: browserVersions, playwright: JSON.parse(readFileSync(path.join(REPO, 'node_modules/playwright/package.json'), 'utf8')).version });
	const waitForQuiet = async () => {
		const until = Date.now() + Number(flags.wait) * 60_000;
		let now;
		while ((now = await busy(2000)) > Number(flags['max-busy']) && Date.now() < until && !stopping) await sleep(5000);
		const frames = await framePace();
		return { busyBefore: now, frames, quiet: now <= Number(flags['max-busy']) && evenFrames(frames), load: os.loadavg().map((n) => +n.toFixed(2)) };
	};
	await closeBrowsers();
	const pace = await framePace();
	if (!evenFrames(pace)) console.log(`[run] WARNING: an empty page is drawn every ${pace.median} ms (90th percentile ${pace.p90}) instead of 16.7; start this through interactive.mjs, or on a quieter machine`);
	await waitForQuiet();
	let next = 0, slice = earlier.filter((r) => r.kind === 'slice').length;
	while (next < todo.length && !stopping && !(flags.minutes && Date.now() - started > Number(flags.minutes) * 60_000)) {
		const load = await waitForQuiet();
		const from = Date.now();
		const meter = os.cpus().reduce(([idle, all], { times }) => [idle + times.idle, all + Object.values(times).reduce((a, b) => a + b)], [0, 0]);
		const first = next;
		// A slice ends between two groups of versions, never inside one, so what is compared was measured under the same load.
		while (next < todo.length && !stopping && (Date.now() - from < Number(flags.slice) * 1000 || (next > 0 && todo[next].id === todo[next - 1].id && todo[next].rep === todo[next - 1].rep))) save({ ...(await sample(todo[next])), slice }), next++;
		const after = os.cpus().reduce(([idle, all], { times }) => [idle + times.idle, all + Object.values(times).reduce((a, b) => a + b)], [0, 0]);
		save({ kind: 'slice', slice, at: new Date(from).toISOString(), seconds: Math.round((Date.now() - from) / 1000), samples: next - first, ...load, busyDuring: +(1 - (after[0] - meter[0]) / (after[1] - meter[1])).toFixed(3) });
		await closeBrowsers();
		slice++;
		const perSample = (Date.now() - started) / next;
		console.log(`[run] ${next}/${todo.length}, processor ${Math.round(load.busyBefore * 100)}% busy before, frames every ${load.frames.median} ms${load.quiet ? '' : ' (over a limit, went on after waiting)'}, about ${Math.round(((todo.length - next) * perSample) / 60_000)} min left`);
	}
	if (next < todo.length) console.log('[run] stopped early; the same command goes on from here');
} catch (error) {
	console.error(error);
	process.exitCode = 1;
} finally {
	await closeBrowsers().catch(() => {});
	await stop();
	process.exit();
}
