import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { replay } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A search box that answers half a second after the last key. `/gap` waits as lodash's debounce does: its timer is set once and
// reads on `Date.now` how long ago the last key was. `/again` sets its timer again with every key.
const page = (gap: boolean) => `<!doctype html><html lang="en"><head><title>Search</title></head><body><main><h1>Search</h1>
<label>Find <input id="q"></label><p id="found">Nothing yet</p></main><script>
const q = document.getElementById('q'), found = document.getElementById('found');
const answer = () => { found.textContent = 'Found ' + q.value; };
let last, timer;
const due = () => { const left = 500 - (Date.now() - last); timer = left <= 0 ? void answer() : setTimeout(due, left); };
q.addEventListener('input', () => { if (${gap}) { last = Date.now(); timer ??= setTimeout(due, 500); } else { clearTimeout(timer); timer = setTimeout(answer, 500); } });
</script></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch({ ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
	server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(req.url === '/gap')));
	origin = await new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
});
after(async () => {
	await browser?.close();
	server.closeAllConnections();
	server.close();
});

for (const route of ['/gap', '/again'])
	test(`a box typed into without a pause answers once, when the word is whole (${route === '/gap' ? 'its wait measured on the clock' : 'its timer set anew with every key'})`, async () => {
		const [typed] = await replay(browser, defaultEnv(origin), route, VIEWPORTS[0]!, { name: 'type', steps: [{ action: 'type', target: { role: 'textbox', name: 'Find', nth: 0 }, value: 'a word of some length', delayMs: 150 }] });
		assert.equal(typed?.failed, undefined);
		assert.ok(typed?.added.some((l) => l.includes('Found a word of some length')), JSON.stringify(typed?.added));
		assert.equal(typed?.reaction?.views?.swaps, 1, JSON.stringify(typed?.reaction?.views));
	});
