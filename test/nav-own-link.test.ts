import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { checkNavigation } from '../src/check/nav-parity.ts';

// A router that swaps <main> in place, as the next page's code arrives: what else stands in <body> stays. No page links to /lone.
const html = (path: string) => `<!doctype html><html lang="en"><head><title>${path}</title><meta name="viewport" content="width=device-width"></head><body><main></main><script>
const draw = () => { document.title = location.pathname; document.querySelector("main").innerHTML = location.pathname === "/lone" ? "<h1>Alone</h1><p>No page links here.</p>" : '<h1>Home</h1><p>Nor from here.</p>'; };
document.addEventListener("click", async (event) => {
	const link = event.target.closest("a");
	if (!link) return;
	event.preventDefault();
	await new Promise((done) => setTimeout(done, 60));
	history.pushState(null, "", link.href);
	draw();
});
addEventListener("popstate", draw);
draw();</script></body></html>`;

test("the link the check adds where no page links is gone from the page it leads to, and from the one gone back to", { timeout: 300_000 }, async () => {
	const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html(req.url!)));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const browser = await chromium.launch();
	try {
		const result = await checkNavigation(browser, defaultEnv(`http://127.0.0.1:${(server.address() as AddressInfo).port}`), ['/', '/lone'], { only: ['/lone'], concurrency: 1 });
		assert.ok(result.pairs.some((pair) => pair.to === '/lone' && pair.inPlace), 'the link was followed in place');
		assert.deepEqual(result.failures.map((f) => `${f.check}: ${f.actual}`), []);
	} finally {
		await browser.close();
		server.close();
	}
});
