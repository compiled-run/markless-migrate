import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, openPage } from '../src/check/browser.ts';
import { VIEWPORTS } from '../src/check/types.ts';
import { fetchAnswer } from '../src/check/stage-reuse.ts';

let browser: Browser;
before(async () => void (browser = await chromium.launch()));
after(() => browser.close());

test("every GET the page sends its own server from script is kept with its answer's hash, which a fetch of it now gives again", async () => {
	const server = createServer((req, res) => {
		if (req.url === '/') return void res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><button onclick="fetch('/api/search?q=a').then(r => r.text()).then(t => document.body.dataset.got = t)">Search</button><img src="/p.png"><script>fetch('/api/data', { method: 'POST', body: '1' }); fetch('/go').then(() => 0)</script>`);
		if (req.url === '/api/search?q=a') return void res.writeHead(200, { 'content-type': 'application/json' }).end('["a1"]');
		if (req.url === '/go') return void res.writeHead(302, { location: '/api/search?q=a' }).end();
		res.writeHead(200).end('x');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	try {
		const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
		const answered = new Map<string, string>();
		const { page, context } = await openPage(browser, defaultEnv(origin, { answered }), VIEWPORTS[0]!);
		await page.goto(origin);
		await page.click('button');
		await page.waitForFunction(() => document.body.dataset.got);
		await page.waitForTimeout(200);
		await context.close();
		// The picture is the page's own file, the POST a write, the redirect's answer has no body: only the searches' answer is kept.
		assert.deepEqual([...answered.keys()], ['/api/search?q=a']);
		assert.equal(answered.get('/api/search?q=a'), `200 ${createHash('sha256').update('["a1"]').digest('base64url')}`);
		assert.equal(await fetchAnswer(origin)('/api/search?q=a'), answered.get('/api/search?q=a'));
	} finally {
		server.close();
	}
});
