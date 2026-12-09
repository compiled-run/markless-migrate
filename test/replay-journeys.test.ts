// `replay` takes a route's stored journeys by a text in their names, replays them on both apps as the behaviour stage does and
// judges them alike: a page whose button stopped answering is red again, one that answers as the old page does is not.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { journeysFile, journeysJson } from '../src/check/artifacts.ts';
import { replayJourneys, storedJourneys } from '../src/check/replay-journeys.ts';

const page = (answers: boolean) => `<!doctype html><html lang="en"><head><title>Counter</title></head><body><main><h1>Counter</h1><p id="n">0</p>
<button type="button" id="go">Add one</button><button type="button" id="other">Other</button></main><script>
document.getElementById('go').addEventListener('click', () => { ${answers ? "const n = document.getElementById('n'); n.textContent = String(Number(n.textContent) + 1);" : ''} });
</script></body></html>`;

const serve = (html: string): Promise<{ server: Server; origin: string }> =>
	new Promise((done) => {
		const server = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});

let browser: Browser;
let dir: string;
const servers: Server[] = [];
let old: string;
let same: string;
let broken: string;
before(async () => {
	browser = await chromium.launch();
	for (const [html, set] of [[page(true), (o: string) => (old = o)], [page(true), (o: string) => (same = o)], [page(false), (o: string) => (broken = o)]] as const) {
		const s = await serve(html);
		servers.push(s.server);
		set(s.origin);
	}
	dir = await mkdtemp(join(tmpdir(), 'replay-journeys-'));
	await mkdir(join(dir, 'journeys'), { recursive: true });
	const journeys = [
		{ name: 'click button "Add one"', steps: [{ action: 'click', target: { role: 'button', name: 'Add one', nth: 0 } }] },
		{ name: 'click button "Other"', steps: [{ action: 'click', target: { role: 'button', name: 'Other', nth: 0 } }] },
	];
	await writeFile(journeysFile(dir, '/'), journeysJson('/', old, journeys as never));
});
after(async () => {
	await browser.close();
	for (const s of servers) s.close();
	await rm(dir, { recursive: true, force: true });
});

test('the stored journeys are taken by a text their names hold', async () => {
	assert.deepEqual((await storedJourneys(dir, '/', 'Add one')).map((j) => j.name), ['click button "Add one"']);
	assert.deepEqual((await storedJourneys(dir, '/', 'nothing like it')).map((j) => j.name), []);
});

test('a journey whose control stopped answering on the new page is red again; the same page is not', { timeout: 120_000 }, async () => {
	const red = await replayJourneys(browser, { old, new: broken, route: '/', journey: 'Add one', dir });
	assert.deepEqual(red.journeys, ['click button "Add one"']);
	assert.ok(red.failures.length > 0, 'the broken page is red');
	assert.ok(red.failures.every((f) => f.check.includes('Add one')), JSON.stringify(red.failures));
	const green = await replayJourneys(browser, { old, new: same, route: '/', journey: 'Add one', dir });
	assert.deepEqual(green.failures, []);
});
