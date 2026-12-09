// A save the page debounces on the still clock while a request it started is still out: on a quiet machine the answer comes back
// before the debounce is due, on a busy one after it. Either way the page saves once, at the same reading: the still clock does
// not let a short timer fire ahead of an answer the page is waiting for.
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { runCheck } from '../src/check/run.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Notes</title></head><body><main><h1>Notes</h1><button id="lang">Bahasa</button><p id="label">Notes</p></main><script>
let timer;
const save = () => { clearTimeout(timer); timer = setTimeout(() => localStorage.setItem('saved-at', String(Date.now())), 300); };
document.getElementById('lang').addEventListener('click', () => {
	save();
	fetch('/words.json').then((r) => r.json()).then((words) => { document.getElementById('label').textContent = words.notes; save(); });
});
</script></body></html>`;

function serve(answerAfterMs: number): Promise<{ server: Server; origin: string }> {
	return new Promise((done) => {
		const server = createServer((req, res) => {
			if (req.url === '/words.json') return void setTimeout(() => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ notes: 'Catatan' })), answerAfterMs);
			res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
		});
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});
}

test('a debounced save reads the same on the still clock whether the answer it waits for comes back before the debounce is due or after it', { timeout: 300_000 }, async () => {
	// The same page; the port's server answers 1.2 s late, as a busy machine does.
	const [old, next] = await Promise.all([serve(0), serve(1200)]);
	const browser = await chromium.launch();
	try {
		const route = (await runCheck({ oldOrigin: old.origin, newOrigin: next.origin, routes: ['/'], viewports: [{ name: 'desktop', width: 1280, height: 800, isMobile: false }], browser })).routes[0]!;
		const saved = route.failures.filter((f) => `${f.expected} ${f.actual}`.includes('saved-at'));
		assert.deepEqual(saved.map((f) => `${f.check}: ${f.expected} | ${f.actual}`), []);
	} finally {
		await browser.close();
		old.server.close();
		next.server.close();
	}
});

test("the checker's own waits in the page (the idle barrier's fallback) never move the page's still clock", { timeout: 120_000 }, async () => {
	const { freezePage, DEFAULT_FREEZE } = await import('../src/check/freeze.ts');
	const { keepCheckerTimer } = await import('../src/check/settle.ts');
	const { idleBarrier } = await import('../src/check/idle.ts');
	const browser = await chromium.launch();
	try {
		const context = await browser.newContext();
		await context.addInitScript(keepCheckerTimer);
		await context.addInitScript(freezePage, { time: DEFAULT_FREEZE.time, seed: DEFAULT_FREEZE.seed });
		const page = await context.newPage();
		await page.setContent('<p>still</p>');
		const before = await page.evaluate(() => Date.now());
		await idleBarrier(page);
		// Its 1.5 s fallback has had time to fire.
		await page.waitForTimeout(1800);
		assert.equal(await page.evaluate(() => Date.now()), before);
	} finally {
		await browser.close();
	}
});
