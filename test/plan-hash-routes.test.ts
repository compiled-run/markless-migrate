import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { plan } from '../src/plan/inventory.ts';

// A hash-routed app on a host that answers every path with its shell (a single-page fallback): `/#/about` is a route,
// `/about` is the same shell with the front page in it. Its pages link with `#/` and its shell names a manifest by a
// relative address, so a request for a deep path finds `/item/manifest.json`, which is no page.
const PAGES: Record<string, string> = { '/': 'Front page', '/about': 'About us', '/item/7': 'Item seven', '/contact': 'Write to us' };
const SHELL = '<!doctype html><html><head><meta charset="utf-8"><title>Shop</title><link rel="manifest" href="manifest.json"></head><body><div id="app"></div><script src="/app.js"></script></body></html>';
const APP = `
const pages = ${JSON.stringify(PAGES)};
function draw() {
	const path = location.hash.replace(/^#/, '') || '/';
	document.getElementById('app').innerHTML = '<nav><a href="#/">Home</a> <a href="#/about">About</a> <a href="#/item/7">Seven</a></nav><h1>' + (pages[path] || 'Not found') + '</h1>';
}
addEventListener('hashchange', draw);
draw();`;

let browser: Browser;
const server = createServer((req, res) => {
	const path = new URL(req.url ?? '/', 'http://x').pathname;
	if (path === '/app.js') res.writeHead(200, { 'content-type': 'text/javascript' }).end(APP);
	else if (path.endsWith('manifest.json') && path !== '/manifest.json') res.writeHead(200, { 'content-type': 'text/html' }).end(SHELL);
	else if (path === '/manifest.json') res.writeHead(200, { 'content-type': 'application/json' }).end('{"name":"Shop"}');
	else res.writeHead(200, { 'content-type': 'text/html' }).end(SHELL);
});
before(async () => {
	browser = await chromium.launch();
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
});
after(async () => {
	await browser?.close();
	server.close();
});

test("plan loads a hash-routed app's routes at /#<route>, lists the source's static routes as the shell's pages, and requests no deep path", async () => {
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const inventory = await plan({ origin, browser, source: join(import.meta.dirname, 'source-fixtures', 'hash-router'), samples: { '/item/:id': '/item/7' } });
	assert.equal(inventory.source?.routing, 'hash');
	const pages = (inventory.allRoutes ?? []).filter((r) => r.status === 200 && /html/.test(r.contentType ?? '')).map((r) => r.route).sort();
	assert.deepEqual(pages, ['/', '/about', '/contact', '/item/7']);
	assert.deepEqual(inventory.routes.map((r) => r.route), ['/', '/about', '/contact', '/item/7']);
	assert.ok(!(inventory.allRoutes ?? []).some((r) => /\/.+\/manifest\.json$/.test(r.route)), (inventory.allRoutes ?? []).map((r) => r.route).join(' '));
});
