// WebKit refuses a fulfilled redirect ("Cannot fulfill with redirect status: 302"), as the front door's 302 got in
// whole-site check run 47957746131 (shards 4 and 13). Here, not in the unit tests: those runners install Chromium alone.
import assert from 'node:assert/strict';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, webkit, type Browser } from 'playwright';
import { defaultEnv, openPage } from '../../src/check/browser.ts';

const desktop = { name: 'desktop', width: 1280, height: 800, isMobile: false } as const;
const listen = async (handler: RequestListener): Promise<Server> => {
	const s = createServer(handler);
	await new Promise<void>((done) => s.listen(0, '127.0.0.1', done));
	return s;
};
const at = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
const page = (who: string): RequestListener => (req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>${who}</title><p id="who">${who} ${req.url}</p><a href="/gone">gone</a>`);

let ported: Server;
let old: Server;
const browsers: Browser[] = [];
before(async () => {
	ported = await listen(page('new'));
	old = await listen(page('old'));
	browsers.push(await chromium.launch(), await webkit.launch());
});
after(async () => {
	await Promise.all(browsers.map((b) => b.close()));
	ported.close();
	old.close();
});

test('in WebKit as in Chromium, a page load the front door sends to the old app lands there, with the history a redirect leaves', async () => {
	const lengths: number[] = [];
	for (const browser of browsers) {
		const env = { ...defaultEnv(at(ported)), frontDoor: { old: at(old), serves: (path: string) => path !== '/gone' } };
		const { context, page: p } = await openPage(browser, env, desktop);
		try {
			await p.goto(`${at(ported)}/`);
			await Promise.all([p.waitForURL(`${at(old)}/gone`), p.click('a')]);
			const name = browser.browserType().name();
			assert.equal(await p.textContent('#who'), 'old /gone', name);
			lengths.push(await p.evaluate(() => history.length));
			await p.goBack();
			assert.equal(p.url(), `${at(ported)}/`, name);
		} finally {
			await context.close();
		}
	}
	assert.equal(lengths[1], lengths[0], 'WebKit keeps the history Chromium keeps');
});
