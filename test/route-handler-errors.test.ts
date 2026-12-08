// A request the checker answers itself can break: WebKit refuses a fulfilled redirect ("Cannot fulfill with redirect
// status: 302"), as the front door's 302 got in whole-site check run 47957746131 (shards 4 and 13). Thrown from a route
// handler, nothing awaited it and the process ended, every other route of the shard with it.
import assert from 'node:assert/strict';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, webkit, type Browser } from 'playwright';
import { defaultEnv, openPage } from '../src/check/browser.ts';
import { isUnverified } from '../src/check/route-state.ts';
import { withDeadline } from '../src/check/run.ts';

const desktop = { name: 'desktop', width: 1280, height: 800, isMobile: false } as const;
const listen = async (handler: RequestListener): Promise<Server> => {
	const s = createServer(handler);
	await new Promise<void>((done) => s.listen(0, '127.0.0.1', done));
	return s;
};
const at = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
const page = (who: string) => (req: Parameters<RequestListener>[0], res: Parameters<RequestListener>[1]) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>${who}</title><p id="who">${who} ${req.url}</p><a href="/gone">gone</a>`);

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

test("an error answering one of a route's requests stops that route, not finished with the error, and the next route is checked", async () => {
	const [browser] = browsers as [Browser];
	const broken = new URL(at(ported));
	broken.hostname = 'localhost';
	// Seeded: the blocker throws for one host the page asks, inside the route handler, as the refused 302 threw.
	const env = { ...defaultEnv(at(ported)), headers: { 'x-routed': '1' }, block: (host: string) => {
		if (host === 'localhost') throw new Error('seeded: the checker broke answering this request');
		return false;
	} };
	const run = { old: env, new: env, frozen: false };
	const check = (path: string, fetchBroken: boolean) =>
		withDeadline(path, run, 30_000, async (scoped) => {
			const { page: p } = await openPage(browser, scoped.old, desktop);
			await p.goto(`${at(ported)}${path}`);
			if (fetchBroken) await p.evaluate((url) => fetch(url).catch(() => {}), `${broken.origin}/data`);
			// The rest of the check: still going when the error comes, as a route's journeys would be.
			await new Promise((done) => setTimeout(done, fetchBroken ? 20_000 : 10));
			return { route: path, ok: true, dimensions: {} as never, failures: [], weight: { old: { downloaded: 0, source: 0, executed: 0 }, new: { downloaded: 0, source: 0, executed: 0 } }, visualDiffs: [], shots: [] };
		});
	const first = await check('/a', true);
	assert.equal(first.ok, false);
	const stop = first.failures.find(isUnverified);
	assert.equal(stop?.check, 'the check of this route', JSON.stringify(first.failures));
	assert.match(stop!.actual, /^it stopped: the checker could not answer a request of the page .*seeded: the checker broke answering this request/);
	const second = await check('/b', false);
	assert.equal(second.ok, true, JSON.stringify(second.failures));
});
