import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, openPage } from '../src/check/browser.ts';
import { DEFAULT_FREEZE } from '../src/check/freeze.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// "Open" sets a 1.2 s timeout going; "Close" first keeps the main thread busy for `?busy=` ms (a slow render), then
// debounces a save of Date.now() by 300 ms. A busy thread lets the 1.2 s timeout come due in real time before the save.
const PAGE = `<!doctype html><button id="open">Open</button><button id="close">Close</button><script>
const busy = Number(new URLSearchParams(location.search).get('busy')) || 0;
const order = [];
document.getElementById('open').onclick = () => {
	setTimeout(() => { order.push('long'); localStorage.setItem('long', String(Date.now())); localStorage.setItem('order', order.join(',')); }, 1200);
};
let save;
document.getElementById('close').onclick = () => {
	const end = performance.now() + busy;
	while (performance.now() < end);
	clearTimeout(save);
	save = setTimeout(() => { order.push('save'); localStorage.setItem('saved', String(Date.now())); localStorage.setItem('order', order.join(',')); }, 300);
};
</script>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
	await browser?.close();
	await new Promise((done) => server?.close(done));
});

async function run(busy: number, throttle: number) {
	const { context, page } = await openPage(browser, defaultEnv(origin), VIEWPORTS[0]!);
	try {
		if (throttle > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: throttle });
		await page.goto(`${origin}/?busy=${busy}`);
		await page.click('#open');
		await page.click('#close');
		await page.waitForFunction(() => localStorage.getItem('order')?.split(',').length === 2, undefined, { timeout: 10_000 });
		return await page.evaluate(() => ({ saved: Number(localStorage.getItem('saved')), long: Number(localStorage.getItem('long')), order: localStorage.getItem('order') }));
	} finally {
		await context.close();
	}
}

test('a busy main thread does not move the still clock: each timeout reads the time it was due, in that order', async () => {
	const t = DEFAULT_FREEZE.time;
	for (const [busy, throttle] of [[0, 1], [600, 1], [1000, 1], [1100, 1], [1500, 1], [0, 4], [1000, 4], [1500, 6]] as const) {
		for (let i = 0; i < 2; i++) {
			const got = await run(busy, throttle);
			assert.deepEqual(got, { saved: t + 300, long: t + 1200, order: 'save,long' }, `busy ${busy} ms, CPU ${throttle}x, run ${i + 1}`);
		}
	}
});

test('a timeout pulled ahead of a later one runs once; one cleared before the later one fires does not run', async () => {
	const { context, page } = await openPage(browser, defaultEnv(origin), VIEWPORTS[0]!);
	try {
		await page.goto(`${origin}/`);
		const got = await page.evaluate(async () => {
			const seen: string[] = [];
			setTimeout(() => seen.push(`long ${Date.now() % 100_000}`), 400);
			const spin = (ms: number) => { const end = performance.now() + ms; while (performance.now() < end); };
			spin(300);
			setTimeout(() => seen.push(`short ${Date.now() % 100_000}`), 200);
			const gone = setTimeout(() => seen.push('cleared'), 250);
			setTimeout(() => clearTimeout(gone), 0);
			spin(300);
			await new Promise((done) => (globalThis as { __markless_migrate_timer__?: typeof setTimeout }).__markless_migrate_timer__!(done, 600));
			return seen;
		});
		const t = DEFAULT_FREEZE.time % 100_000;
		assert.deepEqual(got, [`short ${t + 200}`, `long ${t + 400}`]);
	} finally {
		await context.close();
	}
});

test('an interval tick due before a timeout runs before it, and a cleared interval stops', async () => {
	const { context, page } = await openPage(browser, defaultEnv(origin), VIEWPORTS[0]!);
	try {
		await page.goto(`${origin}/`);
		const got = await page.evaluate(async () => {
			const seen: string[] = [];
			const wait = (ms: number) => new Promise((done) => (globalThis as { __markless_migrate_timer__?: typeof setTimeout }).__markless_migrate_timer__!(done, ms));
			const tick = setInterval(() => seen.push(`tick ${Date.now() % 100_000}`), 100);
			setTimeout(() => seen.push(`timeout ${Date.now() % 100_000}`), 250);
			const end = performance.now() + 600;
			while (performance.now() < end);
			await wait(20);
			const before = seen.slice(0, 3);
			clearInterval(tick);
			const count = seen.length;
			await wait(300);
			return { before, stopped: seen.length === count };
		});
		const t = DEFAULT_FREEZE.time % 100_000;
		assert.deepEqual(got, { before: [`tick ${t + 100}`, `tick ${t + 200}`, `timeout ${t + 250}`], stopped: true });
	} finally {
		await context.close();
	}
});
