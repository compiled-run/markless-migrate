import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, openPage } from '../src/check/browser.ts';
import { DEFAULT_FREEZE, freezePage, pinnedBy } from '../src/check/freeze.ts';
import { trackCanvasDraws } from '../src/check/embeds.ts';
import { blocker } from '../src/check/trackers.ts';
import { VIEWPORTS } from '../src/check/types.ts';

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser?.close());

async function sample(freeze = true) {
	const env = defaultEnv('http://127.0.0.1:1', freeze ? {} : { freeze: false });
	const { context, page } = await openPage(browser, env, VIEWPORTS[0]!);
	try {
		await page.route('http://127.0.0.1:1/', (route) => route.fulfill({ body: '<p>x</p>', contentType: 'text/html' }));
		await page.goto('http://127.0.0.1:1/');
		return await page.evaluate(async () => {
			const first = Date.now();
			const iso = new Date().toISOString();
			const later = await new Promise<number>((done) => setTimeout(() => done(Date.now()), 250));
			return {
				first,
				iso,
				later,
				asString: typeof Date(),
				instance: new Date() instanceof Date,
				explicit: new Date(0).getTime(),
				random: [Math.random(), Math.random()],
				bytes: [...crypto.getRandomValues(new Uint8Array(4))],
				uuid: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : '',
				origin: performance.timeOrigin,
				zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
				language: navigator.language,
			};
		});
	} finally {
		await context.close();
	}
}

test('the clock starts at a fixed instant and moves only when a timer fires, by the time it was due', async () => {
	const a = await sample();
	assert.equal(a.first, DEFAULT_FREEZE.time);
	assert.equal(a.iso, new Date(DEFAULT_FREEZE.time).toISOString());
	assert.equal(a.later, DEFAULT_FREEZE.time + 250);
	assert.equal(a.origin, DEFAULT_FREEZE.time);
	assert.equal(a.asString, 'string');
	assert.equal(a.instance, true);
	assert.equal(a.explicit, 0, 'a date built from a value is untouched');
});

test('a timeout of up to a second counts as pending until it fires or is cleared; longer ones do not', async () => {
	const env = defaultEnv('http://127.0.0.1:1');
	const { context, page } = await openPage(browser, env, VIEWPORTS[0]!);
	try {
		await page.route('http://127.0.0.1:1/', (route) => route.fulfill({ body: '<p>x</p>', contentType: 'text/html' }));
		await page.goto('http://127.0.0.1:1/');
		const counts = await page.evaluate(async () => {
			const pending = () => (globalThis as unknown as { __markless_migrate_pending_timers__: () => number }).__markless_migrate_pending_timers__();
			const debounce = setTimeout(() => {}, 300);
			setTimeout(() => {}, 5000);
			const one = pending();
			clearTimeout(debounce);
			const cleared = pending();
			setTimeout(() => {}, 20);
			const two = pending();
			await new Promise((done) => setTimeout(done, 60));
			return { one, cleared, two, fired: pending() };
		});
		assert.deepEqual(counts, { one: 1, cleared: 0, two: 1, fired: 0 });
	} finally {
		await context.close();
	}
});

test('randomness is seeded: two pages draw the same numbers, bytes and UUIDs, and UUIDs keep the v4 format', async () => {
	const [a, b] = [await sample(), await sample()];
	assert.deepEqual(a.random, b.random);
	assert.notEqual(a.random[0], a.random[1]);
	assert.deepEqual(a.bytes, b.bytes);
	assert.equal(a.uuid, b.uuid);
	assert.match(a.uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('timezone and locale are emulated per run; unfrozen pages keep the real clock', async () => {
	const a = await sample();
	assert.equal(a.zone, 'UTC');
	assert.equal(a.language, 'en-US');
	const real = await sample(false);
	assert.ok(Math.abs(real.first - Date.now()) < 60_000);
});

test('tracker hosts and their subdomains are blocked; the list can be extended and overridden', () => {
	const block = blocker();
	assert.equal(block('www.googletagmanager.com'), true);
	assert.equal(block('googletagmanager.com'), true);
	assert.equal(block('notgoogletagmanager.com'), false);
	assert.equal(block('cms.example.com'), false);
	for (const host of ['cdn.carbonads.com', 'srv.carbonads.net', 'static.cloudflareinsights.com']) assert.equal(block(host), true, host);
	const custom = blocker({ add: ['ads.example.com'], allow: ['googletagmanager.com'] });
	assert.equal(custom('x.ads.example.com'), true);
	assert.equal(custom('www.googletagmanager.com'), false);
});

test('each nondeterminism source the scan finds is reported as pinned, blocked or left to the baseline', () => {
	assert.equal(pinnedBy('Math.random', 'client', DEFAULT_FREEZE), 'pinned in the browser (seeded)');
	assert.equal(pinnedBy('new Date', undefined, DEFAULT_FREEZE), 'pinned in the browser; on the server left to the noise baseline (fixed clock)');
	assert.equal(pinnedBy('Date.now', 'server', DEFAULT_FREEZE), 'not pinned: runs on the server, left to the noise baseline (repeated OLD loads)');
	assert.equal(pinnedBy('analytics', 'client', DEFAULT_FREEZE), 'blocked: its hosts are on the tracker block list');
	assert.equal(pinnedBy('performance.now', 'client', DEFAULT_FREEZE), 'not pinned: relative timers run in real time');
	assert.equal(pinnedBy('feature flag', 'client', DEFAULT_FREEZE), 'not pinned: left to the noise baseline');
	assert.equal(pinnedBy('Math.random', 'client', false), 'not pinned: freezing is off');
});

test('a probe holds timeouts of a second or more, a toast\'s 4 s lifetime included, until it lets them go', async () => {
	const env = defaultEnv('http://127.0.0.1:1', {});
	const { context, page } = await openPage(browser, env, VIEWPORTS[0]!);
	try {
		await page.route('http://127.0.0.1:1/', (route) => route.fulfill({ body: '<p>x</p>', contentType: 'text/html' }));
		await page.goto('http://127.0.0.1:1/');
		const fired = (long: boolean) =>
			page.evaluate(async (long) => {
				const g = globalThis as { __markless_migrate_hold_timers__?: (on: boolean, long?: boolean) => void };
				const seen: string[] = [];
				g.__markless_migrate_hold_timers__!(true, long);
				setTimeout(() => seen.push('3.5 s'), 3500);
				setTimeout(() => seen.push('0.2 s'), 200);
				await new Promise((done) => setTimeout(done, 500));
				const held = [...seen];
				g.__markless_migrate_hold_timers__!(false);
				return held;
			}, long);
		assert.deepEqual(await fired(true), ['0.2 s'], 'held: the 3.5 s timeout does not run while the probe reads');
		const seen = await page.evaluate(async () => {
			const out: string[] = [];
			const g = globalThis as { __markless_migrate_hold_timers__?: (on: boolean, long?: boolean) => void };
			g.__markless_migrate_hold_timers__!(true, true);
			const id = setTimeout(() => out.push('ran'), 1500);
			g.__markless_migrate_hold_timers__!(false);
			await new Promise((done) => setTimeout(done, 1700));
			clearTimeout(id);
			return out;
		});
		assert.deepEqual(seen, ['ran'], 'let go, a held timeout runs its full delay');
	} finally {
		await context.close();
	}
});

// WebKit keeps a lazy iframe's first about:blank window for the same-origin page it then loads and runs the init scripts
// again in it (a shadcn charts page's previews). Freezing that window twice threw from the checker's own script, read as
// the page's console error; it is frozen once, and an error of the page's own still reaches the check.
test("the init scripts run a second time in a window they froze already leave it as it was and throw nothing, and the page's own errors still show", async () => {
	const env = defaultEnv('http://127.0.0.1:1', {});
	const { context, page } = await openPage(browser, env, VIEWPORTS[0]!);
	try {
		const errors: string[] = [];
		page.on('pageerror', (e) => errors.push(e.message));
		await page.route('http://127.0.0.1:1/', (route) => route.fulfill({ body: '<p>x</p>', contentType: 'text/html' }));
		await page.goto('http://127.0.0.1:1/');
		await page.evaluate(() => {
			(globalThis as { before?: unknown }).before = Date;
		});
		await page.evaluate(freezePage, { time: DEFAULT_FREEZE.time + 86_400_000, seed: DEFAULT_FREEZE.seed });
		await page.evaluate(trackCanvasDraws);
		assert.deepEqual(errors, []);
		assert.equal(await page.evaluate(() => Date === (globalThis as { before?: unknown }).before), true, 'the clock is not wrapped again');
		assert.equal(await page.evaluate(() => new Date().toISOString()), new Date(DEFAULT_FREEZE.time).toISOString(), "the window keeps the instant it was frozen at");
		await page.evaluate(() => setTimeout(() => { throw new TypeError("the page's own error"); }));
		await page.waitForTimeout(100);
		assert.deepEqual(errors, ["the page's own error"]);
	} finally {
		await context.close();
	}
});
