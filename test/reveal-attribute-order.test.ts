// What a use reveals is recorded without an empty style attribute: a script that set an inline style and took it off
// again leaves it at whatever moment that ran, so its place among the attributes differs from one visit to the next
// (Base UI's hover card: before data-instant on one recording and after it on the other, pipeline run 48926109203).
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { VIEWPORTS } from '../src/check/types.ts';
import { captureReveals } from '../src/convert/reveal.ts';

// The card's attributes are set in one order on /early and in the other on /late, as two visits' timers would set them.
const page = `<!doctype html><html><body><main><button aria-expanded="false" id="open">Open</button></main>
<script>
const open = document.getElementById('open');
open.addEventListener('click', () => {
	open.setAttribute('aria-expanded', 'true');
	if (location.pathname.startsWith('/popup')) {
		const late = location.pathname === '/popup-late';
		const popup = document.createElement('div');
		if (!late) popup.setAttribute('data-open', '');
		popup.setAttribute('role', 'dialog');
		popup.setAttribute('data-side', 'top');
		const set = (...names) => names.forEach((name) => popup.style.setProperty(name, { position: 'absolute', left: '5px', bottom: '7px', '--height': '10px', '--width': '20px' }[name]));
		if (late) set('position', 'left', 'bottom', '--width', '--height');
		else set('position', '--height', 'left', '--width', 'bottom');
		if (late) popup.setAttribute('data-open', '');
		popup.textContent = 'Popup';
		return document.body.append(popup);
	}
	const card = document.createElement('div');
	card.setAttribute('role', 'dialog');
	card.className = 'card';
	const late = location.pathname === '/late';
	if (late) card.setAttribute('style', '');
	card.setAttribute('data-instant', 'focus');
	if (!late) card.setAttribute('style', '');
	card.innerHTML = '<p data-side="left" class="text">Card</p>';
	document.body.append(card);
});
</script></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((_request, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
	await browser.close();
	server.close();
});

test('two visits whose scripts leave an empty style at different moments record the same markup, without it, the other attributes in the page\'s order', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'reveal-attribute-order-'));
	try {
		const html = async (route: string) => (await captureReveals(browser, origin, route, join(dir, route.slice(1)), [VIEWPORTS[0]!])).reveals.flatMap((r) => r.added.map((a) => a.html));
		const early = await html('/early');
		const late = await html('/late');
		assert.deepEqual(early, ['<div role="dialog" class="card" data-instant="focus"><p data-side="left" class="text">Card</p></div>']);
		assert.deepEqual(late, early);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('a style\'s custom properties and the bare flags a library sets at different moments are recorded in one order, the rest in the page\'s', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'reveal-attribute-order-'));
	try {
		const html = async (route: string) => (await captureReveals(browser, origin, route, join(dir, route.slice(1)), [VIEWPORTS[0]!])).reveals.flatMap((r) => r.added.map((a) => a.html));
		const early = await html('/popup-early');
		assert.deepEqual(early, ['<div role="dialog" data-side="top" style="--height: 10px; --width: 20px; position: absolute; left: 5px; bottom: 7px;" data-open="">Popup</div>']);
		assert.deepEqual(await html('/popup-late'), early);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
