import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { runCheck } from '../src/check/run.ts';

// A source button that shows its card: the old page at once, the port after a 500 ms timer (an open delay), and a broken
// port never. A visitor sees the card on both working pages.
const page = (open: string) => `<!doctype html><html lang="en"><head><title>Citation</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Streaming</h1><p>Routes stream <button id="cite">nextjs.org</button></p><div id="card"></div></main><script>document.getElementById("cite").addEventListener("click", () => { ${open} });</script></body></html>`;
const show = 'document.getElementById("card").innerHTML = "<a href=\\"https://nextjs.org/docs\\">nextjs.org</a><p>How the App Router streams a route.</p>";';
const OLD = page(show);
const LATE = page(`setTimeout(() => { ${show} }, 500);`);
const NEVER = page('');

function serve(html: string): Promise<{ server: Server; origin: string }> {
	return new Promise((done) => {
		const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});
}

async function taps(next: string): Promise<string[]> {
	const [old, port] = await Promise.all([serve(OLD), serve(next)]);
	const browser = await chromium.launch();
	try {
		const route = (await runCheck({ oldOrigin: old.origin, newOrigin: port.origin, routes: ['/'], viewports: [{ name: 'desktop', width: 1280, height: 800, isMobile: false }], browser, touch: { profiles: ['android'] } })).routes[0]!;
		return route.failures.filter((f) => f.check.startsWith('tap ')).map((f) => `${f.check}: ${f.actual.split('; in turn')[0]}`);
	} finally {
		await browser.close();
		old.server.close();
		port.server.close();
	}
}

test('a tap the page answers on a timer is read once that timer has run, as a journey step is: a card shown 500 ms after the tap is the answer', { timeout: 300_000 }, async () => {
	// Before, the tap was read once the network was idle and the DOM had held still for 200 ms, before the timer ran: red as `nothing changes`.
	assert.deepEqual(await taps(LATE), []);
});

test('a port that never shows the card is still red at the tap', { timeout: 300_000 }, async () => {
	assert.deepEqual(await taps(NEVER), ['tap button "nextjs.org" on an Android phone (Chromium): nothing changes: button "nextjs.org" answers a mouse click but not a tap']);
});
