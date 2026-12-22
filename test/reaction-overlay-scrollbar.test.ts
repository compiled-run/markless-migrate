import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { replay } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A page a little taller than the window with its button below the first screen: the step scrolls to it. Where scrollbars lie
// over the page (a Mac's default) the scrollbar shows for that scroll and fades out while the answer is on its way; elsewhere
// it stands still.
const PAGE = `<!doctype html><html lang="en"><head><title>Long</title><style>
body { margin: 0; font: 16px sans-serif } main { min-height: 1100px; display: flex; flex-direction: column; justify-content: space-between } #saved { visibility: hidden; height: 40px; background: rgb(200, 30, 30) }
</style></head><body><main><h1>Settings</h1><div><div id="saved">Saved</div><button aria-pressed="false" onclick="fetch('/follow', { method: 'POST' }).then(() => this.setAttribute('aria-pressed', 'true'))">Follow</button>
<button onclick="document.getElementById('saved').style.visibility = 'visible'">Save</button></div></main></body></html>`;

// The same in a part of the page that scrolls by itself.
const PANEL = PAGE.replace('main { min-height: 1100px;', 'main { height: 500px; width: 900px; overflow-y: auto; box-sizing: border-box;').replace('<h1>Settings</h1>', '<h1>Settings</h1><div style="flex: none; height: 900px"></div>');

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch({ ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
	server = createServer((req, res) => {
		const html = req.url === '/panel' ? PANEL : PAGE;
		const answer = () => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(req.method === 'POST' ? '' : html);
		if (req.method === 'POST') setTimeout(answer, 1500);
		else answer();
	});
	origin = await new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
});
after(async () => {
	await browser?.close();
	server.closeAllConnections();
	server.close();
});

const regions = async (name: string, route = '/') => (await replay(browser, defaultEnv(origin), route, VIEWPORTS[0]!, { name, steps: [{ action: 'click', target: { role: 'button', name, nth: 0 } }] }))[0]?.reaction?.regions;

test("the page's scrollbar fading out after the step scrolled to its control is no answer of the step", async () => {
	// Which picture holds the scrollbar depends on the moment: before the fix about one press in three did.
	for (let press = 0; press < 4; press++) assert.deepEqual(await regions('Follow'), []);
});

test("nor is the scrollbar of a part that scrolls by itself", async () => {
	for (let press = 0; press < 4; press++) assert.deepEqual(await regions('Follow', '/panel'), []);
});

test('what the step shows across the page is still read, beside the scrollbar', async () => {
	assert.ok((await regions('Save'))?.some((b) => b.width > 600), 'the line across the page is read');
});
