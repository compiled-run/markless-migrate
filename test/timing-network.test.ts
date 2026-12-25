import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { measureOnce } from '../src/check/responsiveness.ts';
import { speeds } from '../src/check/responsiveness-compare.ts';
import { TimedNetwork } from '../src/check/timing-network.ts';

// The server draws the page for the window its cookie names; a page of the other kind notes the window and loads again.
const page = (phone: boolean) => `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>List</title><script>
const phone = matchMedia('(max-width: 767px)').matches ? 1 : 0;
if (!document.cookie.includes('phone=' + phone)) { document.cookie = 'phone=' + phone + ';path=/'; location.reload(); }
</script></head><body><main><h1>List</h1><p id="out"></p>${phone ? '' : '<button onclick="out.textContent=\'wide\'">Sort</button>'}</main></body></html>`;

test('while a page is timed, one that notes the phone in a cookie and loads again gets its phone page, not the stored desktop one', { timeout: 120_000 }, async () => {
	let documents = 0;
	const server = createServer((req, res) => {
		if (req.url !== '/') return void res.writeHead(404).end();
		documents++;
		res.writeHead(200, { 'content-type': 'text/html' }).end(page(/phone=1/.test(req.headers.cookie ?? '')));
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const env = defaultEnv(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
	const browser = await chromium.launch();
	try {
		const [desktop, throttled] = speeds(4);
		const step = { kind: 'click', target: { role: 'button', name: 'Sort', nth: 0 } } as unknown as Parameters<typeof measureOnce>[4];
		const network = new TimedNetwork(0);
		assert.equal((await measureOnce(browser, env, '/', desktop!, step, 1_000, network)).result, 'changed');
		assert.equal((await measureOnce(browser, env, '/', throttled!, step, 1_000, network)).result, 'none', 'the phone page has no such button');
		const asked = documents;
		await measureOnce(browser, env, '/', throttled!, step, 1_000, network);
		assert.equal(documents, asked, 'and each page is still fetched once');
	} finally {
		await browser.close();
		server.close();
	}
});
