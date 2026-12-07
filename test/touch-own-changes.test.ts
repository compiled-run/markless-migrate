import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { runCheck } from '../src/check/run.ts';
import { judgeTouch, type Tap } from '../src/check/touch-compare.ts';

// Both pages answer the tap alike. The old page also mounts an empty toaster region on its own, 800 ms after it loads: after
// a tap journey has settled the page and read it, before the tap's answer is read. The new page has the region from the start.
const page = (late: boolean) => `<!doctype html><html lang="en"><head><title>Touch</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Plans</h1><button id="both">Show price</button><p id="price"></p></main>${late ? '' : '<section aria-label="Notifications"></section>'}<script>document.getElementById("both").addEventListener("click", () => { document.getElementById("price").textContent = "Price: 10 EUR"; });${late ? 'addEventListener("load", () => setTimeout(() => { const s = document.createElement("section"); s.setAttribute("aria-label", "Notifications"); document.body.append(s); }, 800));' : ''}</script></body></html>`;

function serve(html: string): Promise<{ server: Server; origin: string }> {
	return new Promise((done) => {
		const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});
}

test('a region the old page mounts on its own while a tap is read is no tap answer the port misses', { timeout: 300_000 }, async () => {
	const [old, next] = await Promise.all([serve(page(true)), serve(page(false))]);
	const browser = await chromium.launch();
	try {
		const route = (await runCheck({ oldOrigin: old.origin, newOrigin: next.origin, routes: ['/'], viewports: [{ name: 'desktop', width: 1280, height: 800, isMobile: false }], browser, touch: { profiles: ['android'] } })).routes[0]!;
		// Before, `tap button "Show price"`: the old page "answered" with + region "Notifications" too, which the new page already showed.
		assert.deepEqual(route.failures.filter((f) => f.check.startsWith('tap ')).map((f) => `${f.check}: ${f.expected} / ${f.actual}`), []);
	} finally {
		await browser.close();
		old.server.close();
		next.server.close();
	}
});

test("a line a side's untouched page changes on its own is left out of that side's taps; the tap's own answer is still compared", () => {
	const tap = (added: string[]): Tap => ({ url: '/', navigated: false, added, removed: [] });
	const target = { role: 'button', name: 'Show price', nth: 0 };
	const region = '- region "Notifications"';
	const control = (news: Tap[]) => ({ targets: [target], old: news.map(() => [tap(['- paragraph: Price: 10 EUR', region])]), new: [news[0]!], news: news.slice(1).map((n) => [n]) });
	const own = { old: { added: [region], removed: [] }, new: { added: [], removed: [] } };
	const alike = control(Array.from({ length: 5 }, () => tap(['- paragraph: Price: 10 EUR'])));
	assert.equal(judgeTouch('/', { profiles: [{ profile: 'android', controls: [alike] }] }).length, 1, 'without the untouched reads, the region reads as the tap answer');
	assert.deepEqual(judgeTouch('/', { profiles: [{ profile: 'android', controls: [alike], own }] }), []);
	// A tap the port answers with nothing stays red, its evidence without the region.
	const [row] = judgeTouch('/', { profiles: [{ profile: 'android', controls: [control(Array.from({ length: 5 }, () => tap([])))], own }] });
	assert.equal(row?.expected, '+ - paragraph: Price: 10 EUR');
	assert.match(row!.actual, /^nothing changes: .*the old page answered 5 of 5 taps, the new page 0 of 5 \(p = 0\.004\)$/);
});
