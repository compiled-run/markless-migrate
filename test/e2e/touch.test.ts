import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { runCheck } from '../../src/check/run.ts';

// A menu the port opens when a mouse pointer comes over it, as hover menus filter by pointerType: a finger's tap never opens it.
const page = (open: string) => `<!doctype html><html lang="en"><head><title>Menu</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Store</h1><button id="menu" aria-expanded="false">Categories</button><ul id="list" hidden><li>Shoes</li><li>Hats</li></ul></main><script>const b = document.getElementById("menu"); const show = () => { document.getElementById("list").hidden = false; b.setAttribute("aria-expanded", "true"); }; ${open}</script></body></html>`;

function serve(html: string): Promise<{ server: Server; origin: string }> {
	return new Promise((done) => {
		const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});
}

test('a menu that opens for a mouse pointer alone is red when a finger taps it on an iPhone in WebKit and on an Android phone in Chromium', { timeout: 300_000 }, async () => {
	const [old, next] = await Promise.all([serve(page('b.addEventListener("click", show);')), serve(page('b.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") show(); });'))]);
	const browser = await chromium.launch();
	try {
		const route = (await runCheck({ oldOrigin: old.origin, newOrigin: next.origin, routes: ['/'], viewports: [{ name: 'desktop', width: 1280, height: 800, isMobile: false }], browser, touch: {} })).routes[0]!;
		const taps = route.failures.filter((f) => f.check.startsWith('tap '));
		assert.deepEqual(taps.map((f) => f.viewport).sort(), ['android', 'iphone'], route.failures.map((f) => `${f.check}: ${f.actual}`).join('\n'));
		const iphone = taps.find((f) => f.viewport === 'iphone')!;
		assert.equal(iphone.check, 'tap button "Categories" on an iPhone (WebKit)');
		assert.match(iphone.expected, /listitem: Hats/);
		// What happened inside each page, read in WebKit: the finger lands on the button on both sides; the port's only
		// listener is for pointerenter, not a tap's events, so none is attached and none runs; the original's click runs.
		const [, port, original] = iphone.actual.split(/; inside the (?:new|old) page: /);
		assert.match(port!, /^hit button "Categories" \(complete\); listening none; events [^;]*click[^;]*; ran none$/, port);
		assert.match(original!, /^hit button "Categories" \(complete\); listening click 1; events [^;]*click[^;]*; ran click on button#menu x1$/, original);
	} finally {
		await browser.close();
		old.server.close();
		next.server.close();
	}
});

// The iPhone half of test/touch.test.ts's tap test, here because the unit job installs Chromium alone: a port that answers a mouse pointer alone is red on an iPhone in WebKit, and each side's tap keeps what happened inside the page.
const plans = (script: string) => `<!doctype html><html lang="en"><head><title>Touch</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Plans</h1><button id="details">Show details</button><button id="both">Show price</button><p id="out"></p><p id="price"></p></main><script>${script}document.getElementById("both").addEventListener("click", () => { document.getElementById("price").textContent = "Price: 10 EUR"; });</script></body></html>`;

test('a control that answers a mouse click but not a finger tap is red on an iPhone in WebKit, with what happened inside each page', { timeout: 300_000 }, async () => {
	const [old, next] = await Promise.all([
		serve(plans('document.getElementById("details").addEventListener("click", () => { document.getElementById("out").textContent = "Details shown"; });')),
		serve(plans('document.getElementById("details").addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") document.getElementById("out").textContent = "Details shown"; });')),
	]);
	const browser = await chromium.launch();
	try {
		const route = (await runCheck({ oldOrigin: old.origin, newOrigin: next.origin, routes: ['/'], viewports: [{ name: 'desktop', width: 1280, height: 800, isMobile: false }], browser, touch: { profiles: ['iphone'] } })).routes[0]!;
		const taps = route.failures.filter((f) => f.check.startsWith('tap '));
		assert.deepEqual(taps.map((f) => `${f.check} (${f.viewport}): ${f.actual.split('; in turn')[0]}`), ['tap button "Show details" on an iPhone (WebKit) (iphone): nothing changes: button "Show details" answers a mouse click but not a tap']);
		assert.match(taps[0]!.actual, /in turn under the same load, the old page answered 5 of 5 taps, the new page 0 of 5 \(p = 0\.004\)/);
		const [, newSide, oldSide] = taps[0]!.actual.split(/; inside the (?:new|old) page: /);
		assert.match(newSide!, /^hit button "Show details" \(complete\); listening pointerdown 1; events [^;]*click[^;]*; ran pointerdown on button#details x1$/, newSide);
		assert.match(oldSide!, /^hit button "Show details" \(complete\); listening click 1; events [^;]*click[^;]*; ran click on button#details x1$/, oldSide);
		assert.equal(route.failures.filter((f) => f.dimension === 'behaviour' && !f.check.startsWith('tap ')).length, 0, 'the desktop click answers alike on both sides');
	} finally {
		await browser.close();
		old.server.close();
		next.server.close();
	}
});
