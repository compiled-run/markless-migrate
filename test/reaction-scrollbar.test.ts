import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { replay } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A page taller than the window, so Chromium (launched as check launches it, scrollbars shown) paints a scrollbar at its right
// edge, 16 px wide as on the Linux runners (styled, so a Mac's overlay scrollbars draw it the same way). "Longer" adds
// content far below the first screen: only the scrollbar's thumb changes in the window. "Banner" shows a line at the top of
// the window, a change a visitor sees. `rtl` puts the root right to left, where Chromium still draws the scrollbar on the right.
const page = (rtl: boolean) => `<!doctype html><html lang="en"${rtl ? ' dir="rtl"' : ''}><head><title>Long</title><style>
::-webkit-scrollbar { width: 16px; height: 16px; background: rgb(240, 240, 240) } ::-webkit-scrollbar-thumb { background: rgb(120, 120, 120) }
body { margin: 0; font: 16px sans-serif } main { min-height: 1600px } #banner { display: none; height: 40px; background: rgb(200, 30, 30) }
#tail { height: 0 } #tail.long { height: 2400px }
</style></head><body><div id="banner">Saved</div><main><h1>Long page</h1>
<button onclick="document.getElementById('tail').classList.add('long')">Longer</button>
<button onclick="document.getElementById('banner').style.display = 'block'">Banner</button>
</main><div id="tail"></div></body></html>`;

// The browser's own scrollbar. A Mac's takes no room, and its thumb shows only for a moment after a scroll: the picture before a
// step holds it, as the page was just scrolled to the step's button, and the one after it does not where the answer takes a second.
const plain = `<!doctype html><html lang="en"><head><title>Long</title><style>body { margin: 0; font: 16px sans-serif } main { min-height: 2400px }</style></head>
<body><main><h1>Long page</h1></main><button onclick="setTimeout(() => {}, 950)">End</button></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch({ ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
	server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(req.url === '/plain' ? plain : page(req.url === '/rtl')));
	origin = await new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
});
after(async () => {
	await browser?.close();
	server.closeAllConnections();
	server.close();
});

const click = (name: string) => ({ action: 'click' as const, target: { role: 'button', name, nth: 0 } });

for (const route of ['/', '/rtl']) {
	const dir = route === '/' ? 'left to right' : 'right to left';
	test(`a step that only makes the page longer changes no part of the view: the scrollbar's thumb is not the step's answer (${dir})`, async () => {
		const [longer] = await replay(browser, defaultEnv(origin), route, VIEWPORTS[0]!, { name: 'longer', steps: [click('Longer')] });
		assert.ok(longer?.reaction, 'the step ran and its reaction was read');
		// Before, the reading held the thumb: `the view changes at (1264, 0) 16x...`.
		assert.deepEqual(longer.reaction.regions, []);
	});

	test(`a step that shows something in the view is still read as changing it, beside the scrollbar (${dir})`, async () => {
		const [banner] = await replay(browser, defaultEnv(origin), route, VIEWPORTS[0]!, { name: 'banner', steps: [click('Banner')] });
		const regions = banner?.reaction?.regions ?? [];
		assert.ok(regions.some((b) => b.y < 40 && b.width > 600), JSON.stringify(regions));
	});
}

test("a scrollbar's thumb drawn over the page for a moment is not the step's answer", async () => {
	const [end] = await replay(browser, defaultEnv(origin), '/plain', VIEWPORTS[0]!, { name: 'end', steps: [click('End')] });
	assert.deepEqual(end?.reaction?.regions, []);
});
