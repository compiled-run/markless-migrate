import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { observeTouch } from '../src/check/touch.ts';

// The old app keeps its route after the `#`, the port in the path: one page, one link to another, the same on both.
const page = (go: string, at: string) => `<!doctype html><html lang="en"><head><title>Plans</title><meta name="viewport" content="width=device-width"></head><body><main></main><script>
const draw = () => { document.querySelector("main").innerHTML = ${at}.endsWith("/next") ? "<h1>Next</h1>" : '<h1>Plans</h1><button>Go on</button>'; document.querySelector("button")?.addEventListener("click", () => { ${go}; draw(); }); };
draw();</script></body></html>`;
const HASH = page('location.hash = "#/next"', 'location.hash');
const PATH = page('history.pushState(null, "", "/next")', 'location.pathname');

function serve(html: string): Promise<{ server: Server; origin: string }> {
	return new Promise((done) => {
		const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});
}

test('a tap is compared by the route it ends at, whether after the # or in the path, and only a tap that differs is taken again', { timeout: 300_000 }, async () => {
	const [old, port] = await Promise.all([serve(HASH), serve(PATH)]);
	const browser = await chromium.launch();
	try {
		const sides = { old: defaultEnv(old.origin, { routing: 'hash' }), new: defaultEnv(port.origin) };
		const button = (name: string) => [{ role: 'button', name, nth: 0 }];
		const row = await observeTouch({ chromium: browser }, sides, '/', [button('Go on'), button('Only on the desktop')], { profiles: ['android'] });
		const [goes, absent] = row.profiles[0]!.controls;
		assert.deepEqual([goes!.old[0]![0]!, goes!.new[0]!].map((t) => [t.url, t.navigated]), [['/next', true], ['/next', true]]);
		// One wait says that a control is not there; scrolling to it and tapping it each waited as long again.
		assert.deepEqual([absent!.old[0]![0]!, absent!.new[0]!].map((t) => [t.url, t.failed]), [['/', 'the control is not on the page'], ['/', 'the control is not on the page']]);
		assert.deepEqual([goes!.old.length, absent!.old.length], [1, 1], 'no rounds where both sides answer alike');
	} finally {
		await browser.close();
		old.server.close();
		port.server.close();
	}
});
