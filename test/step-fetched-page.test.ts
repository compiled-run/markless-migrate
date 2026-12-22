import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { replay, type Step } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A list whose pages are fetched as framework data (`/orders.data`), one of them ahead of its press, and a button that saves.
const PAGE = `<!doctype html><html lang="en"><head><title>Orders</title></head><body><main><h1 id="h">Orders</h1>
<button id="next">Next</button><button id="ahead">Fetch ahead</button><button id="shown">Show</button><button id="save">Save</button><button id="again">Refresh</button><button id="twice">Refresh twice</button></main><script>
const on = (id, run) => document.getElementById(id).addEventListener('click', run);
const show = (at) => { history.pushState(null, '', at); document.getElementById('h').textContent = at; };
on('next', async () => { await fetch('/orders.data?page=2'); show('/orders?page=2'); });
on('ahead', () => fetch('/orders.data?page=3'));
on('shown', () => show('/orders?page=3'));
on('save', () => fetch('/save', { method: 'POST', body: 'a=1' }));
on('again', () => fetch('/orders.data' + location.search));
on('twice', async () => { await fetch('/orders.data' + location.search); await fetch('/orders.data' + location.search); });
</script></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((req, res) => res.writeHead(200, { 'content-type': req.url === '/orders' ? 'text/html; charset=utf-8' : 'application/json' }).end(req.url === '/orders' ? PAGE : '{}'));
	origin = await new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
});
after(async () => {
	await browser?.close();
	server.closeAllConnections();
	server.close();
});

const press = (name: string): Step => ({ action: 'click', target: { role: 'button', name, nth: 0 } });
const paged = async (...names: string[]) => (await replay(browser, defaultEnv(origin), '/orders', VIEWPORTS[0]!, { name: names.join(', '), steps: names.map(press) })).map((r) => Boolean(r.paged));

test('a page an earlier step fetched is not fetched again by a later step that stays on it', async () => {
	assert.deepEqual(await paged('Next', 'Save'), [true, false]);
});

test('a page the step fetches again counts, and so does one fetched ahead that the step then goes to', async () => {
	assert.deepEqual(await paged('Next', 'Refresh'), [true, true]);
	assert.deepEqual(await paged('Fetch ahead', 'Show'), [false, true]);
});

test('a page the step fetches more than once says how many times more', async () => {
	const [once, twice] = await replay(browser, defaultEnv(origin), '/orders', VIEWPORTS[0]!, { name: 'refresh', steps: [press('Refresh'), press('Refresh twice')] });
	assert.deepEqual([once?.paged, once?.refetched, twice?.paged, twice?.refetched], [true, undefined, true, 1]);
});
