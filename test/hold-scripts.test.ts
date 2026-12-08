import assert from 'node:assert/strict';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { holdScriptsWhileParsing } from '../src/check/capture.ts';

// A document whose tail comes only once its parser-blocking script has run, and, with ?after-async, once its async script
// has run too: without the hold, that async script runs with the document half parsed, as a Next.js page's React may.
let browser: Browser;
let origin: string;
const server = createServer((request, response) => {
	const url = new URL(request.url!, 'http://x');
	const script = (body: string) => response.writeHead(200, { 'content-type': 'text/javascript' }).end(body);
	if (url.pathname === '/async.js') return script(`window.asyncSaw = [document.readyState, !!document.getElementById('end')]; fetch('/signal?async');`);
	if (url.pathname === '/blocking.js') return script(`window.blockingSaw = !!document.getElementById('end'); fetch('/signal?blocking');`);
	if (url.pathname === '/defer.js') return script(`window.deferSaw = !!document.getElementById('end');`);
	if (url.pathname === '/signal') {
		signals.add(url.search.slice(1));
		response.end();
		return void tail?.();
	}
	response.writeHead(200, { 'content-type': 'text/html' });
	response.write('<!doctype html><html><head><script src="/async.js" async></script><script src="/defer.js" defer></script></head><body><p>start</p><script src="/blocking.js"></script>');
	signals.clear();
	const needs = url.searchParams.has('after-async') ? ['blocking', 'async'] : ['blocking'];
	tail = () => {
		if (!needs.every((n) => signals.has(n))) return;
		tail = undefined;
		finish(response);
	};
});
const signals = new Set<string>();
let tail: (() => void) | undefined;
const finish = (response: ServerResponse) => response.end('<p id="end">end</p></body></html>');

before(async () => {
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	browser = await chromium.launch();
});
after(async () => {
	await browser?.close();
	server.close();
});

const seen = (page: import('playwright').Page) => page.evaluate(() => {
	const w = window as unknown as { asyncSaw: [string, boolean]; blockingSaw: boolean; deferSaw: boolean };
	return { async: w.asyncSaw, blocking: w.blockingSaw, defer: w.deferSaw };
});

test('without the hold, an async script can run while the document is half parsed', async () => {
	const page = await browser.newPage();
	await page.goto(`${origin}/?after-async`);
	assert.deepEqual(await seen(page), { async: ['loading', false], blocking: false, defer: true });
	await page.close();
});

test('held, an async script runs only once the document is parsed; a parser-blocking script still runs where the parser meets it', async () => {
	const page = await browser.newPage();
	const release = await holdScriptsWhileParsing(page);
	await page.goto(`${origin}/`);
	await release();
	const { async: [state, end], blocking, defer } = await seen(page);
	assert.notEqual(state, 'loading');
	assert.equal(end, true);
	assert.equal(blocking, false, 'the blocking script ran before the rest of the document was parsed');
	assert.equal(defer, true);
	await page.close();
});
