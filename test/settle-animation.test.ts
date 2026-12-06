import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import { DEFAULT_FREEZE, freezePage } from '../src/check/freeze.ts';
import { quiet } from '../src/check/journeys.ts';
import { keepCheckerTimer } from '../src/check/settle.ts';

// A panel that leaves once its 300 ms exit animation ends, as Radix's Presence removes closed content on animationend.
const PAGE = `<!doctype html><style>@keyframes up { from { height: 40px } to { height: 0 } } #panel { height: 40px; overflow: hidden } #panel.closing { animation: up 300ms ease-out }</style>
<button id="close">Close</button><div id="panel">Shipping</div>
<script>document.getElementById('close').onclick = () => { const p = document.getElementById('panel'); p.className = 'closing'; p.addEventListener('animationend', () => p.remove(), { once: true }); };</script>`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(async () => {
	await browser?.close();
});

// A page with its clock frozen, as check opens it: with the checker's own timer kept, the settle waits in the page; without, it is polled from the checker.
async function open(html: string, checker: boolean): Promise<Page> {
	const context = await browser.newContext();
	if (checker) await context.addInitScript(keepCheckerTimer);
	await context.addInitScript(freezePage, { time: DEFAULT_FREEZE.time, seed: DEFAULT_FREEZE.seed });
	const page = await context.newPage();
	await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: html }));
	await page.goto('http://settle.test/');
	return page;
}

for (const checker of [true, false]) {
	const how = checker ? 'waited for in the page' : 'polled from the checker';

	test(`a step settles once an exit animation of up to a second has ended, so what it removes is gone (${how})`, async () => {
		const page = await open(PAGE, checker);
		try {
			await page.click('#close');
			await quiet(page, () => 0);
			assert.equal(await page.locator('#panel').count(), 0);
		} finally {
			await page.context().close();
		}
	});

	test(`an endless animation does not hold a step (${how})`, async () => {
		const page = await open('<!doctype html><style>@keyframes spin { to { rotate: 1turn } } i { display: block; animation: spin 1s linear infinite }</style><i></i>', checker);
		try {
			const started = Date.now();
			await quiet(page, () => 0);
			assert.ok(Date.now() - started < 2_000, `quiet took ${Date.now() - started} ms`);
		} finally {
			await page.context().close();
		}
	});

	test(`a step waits for a timeout of up to a second the page set (${how})`, async () => {
		const page = await open('<!doctype html><button onclick="setTimeout(() => document.body.append(Object.assign(document.createElement(\'p\'), { textContent: \'Saved\' })), 400)">Save</button>', checker);
		try {
			await page.click('button');
			await quiet(page, () => 0);
			assert.equal(await page.locator('p').count(), 1);
		} finally {
			await page.context().close();
		}
	});
}

test('waiting in the page does not move the frozen clock or count as the page\'s timers', async () => {
	const page = await open('<!doctype html><p>Still</p>', true);
	try {
		const before = await page.evaluate(() => Date.now());
		await quiet(page, () => 0);
		await quiet(page, () => 0);
		assert.equal(await page.evaluate(() => Date.now()), before);
		assert.equal(await page.evaluate(() => (globalThis as { __markless_migrate_pending_timers__?: () => number }).__markless_migrate_pending_timers__?.()), 0);
	} finally {
		await page.context().close();
	}
});

test('a request the checker sees in flight holds a page that is idle in itself', async () => {
	const page = await open('<!doctype html><p>Loading</p>', true);
	try {
		let inflight = 1;
		setTimeout(() => (inflight = 0), 500);
		const started = Date.now();
		await quiet(page, () => inflight);
		assert.ok(Date.now() - started >= 650, `quiet returned after ${Date.now() - started} ms, while the request was in flight or just finished`);
	} finally {
		await page.context().close();
	}
});

// The checker sees a request only when it samples, every 25 ms: a request that ends just before a sample ended after the
// last sample that saw it, so the quiet window starts at the first sample that finds it gone, never at the last that saw it.
for (const checker of [true, false]) {
	test(`a request that ends between two samples holds the page for the whole quiet window after it ended (${checker ? 'waited for in the page' : 'polled from the checker'})`, async () => {
		const page = await open('<!doctype html><p>Loading</p>', checker);
		try {
			for (let round = 0; round < 3; round++) {
				const started = Date.now();
				let inflight = 1;
				let ended = Infinity;
				const read = () => {
					if (inflight && ended === Infinity && Date.now() - started >= 300) {
						ended = -1;
						setTimeout(() => ((inflight = 0), (ended = Date.now())), 20);
					}
					return inflight;
				};
				await quiet(page, read);
				const returned = Date.now();
				assert.ok(ended > 0 && returned - ended >= 150, `quiet returned ${returned - ended} ms after the request ended`);
			}
		} finally {
			await page.context().close();
		}
	});
}
