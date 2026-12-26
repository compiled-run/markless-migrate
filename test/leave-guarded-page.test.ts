import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { answerDialogs, loadPage } from '../src/check/infrastructure.ts';
import { checkProbes } from '../src/check/probes.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A save that shows another page at once and can be undone for a while: until then the browser asks before the page is left.
const page = `<!doctype html><html lang="en"><title>Edit</title><main><h1>Edit</h1><button id="save">Save</button></main>
<script>save.onclick = () => { addEventListener('beforeunload', (event) => event.preventDefault()); history.pushState(null, '', '/shown'); };</script></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((_req, res) => void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
	await browser?.close();
	server?.close();
});

test('a page that asks before it is left is left, and any other dialog is dismissed', async () => {
	const tab = await browser.newPage();
	answerDialogs(tab);
	await loadPage(tab, origin);
	assert.equal(await tab.evaluate(() => confirm('Delete it?')), false);
	await tab.getByRole('button', { name: 'Save' }).click();
	await loadPage(tab, `${origin}/next`);
	assert.equal(tab.url(), `${origin}/next`);
	await tab.close();
});

test('the probes of a page run to the end where a button saves, leaves the page and can still be undone', async () => {
	const env = defaultEnv(origin);
	const result = await checkProbes(browser, { old: env, new: env }, '/edit', VIEWPORTS[0]!);
	assert.deepEqual(result.failures, []);
});
