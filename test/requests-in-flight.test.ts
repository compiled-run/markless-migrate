import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { trackRequests } from '../src/check/settle.ts';

// A page that sets a cookie and loads itself again at once, as an app that corrects what the server guessed does. The browser
// drops what the first document had only queued (here more preloads than it opens connections for) and reports no end for it.
const PRELOADS = Array.from({ length: 40 }, (_, i) => `<link rel="modulepreload" href="/part-${i}.js">`).join('');
const html = (again: boolean) => `<!doctype html><html lang="en"><head><title>Twice</title>${again ? '<script>document.cookie = "seen=1"; location.reload();</script>' : ''}${PRELOADS}</head><body><h1>Twice</h1></body></html>`;

test('requests of a document that was replaced as it loaded are not waited for', { timeout: 120_000 }, async () => {
	const server = createServer((request, response) => {
		if (request.url!.endsWith('.js')) return void setTimeout(() => response.writeHead(200, { 'content-type': 'text/javascript' }).end('export {};'), 20);
		response.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(html(!request.headers.cookie?.includes('seen=1')));
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const requests = trackRequests(page);
		await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, { waitUntil: 'commit' });
		assert.equal(await requests.quiet(200, 10_000), true, `${requests.inflight()} requests counted as under way after 10 s`);
		requests.dispose();
	} finally {
		await browser.close();
		server.close();
	}
});
