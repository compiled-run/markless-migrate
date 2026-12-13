import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { explore } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// "Share" focuses a field holding a link to this page, as a collaboration dialog's link field does: the link names the address
// the page was served from, which differs between the original and the port.
const page = `<!doctype html><html lang="en"><head><title>Share</title></head><body><main><h1>Board</h1>
<button type="button" id="share">Share</button><input id="link" readonly aria-label="Link" hidden></main><script>
const link = document.getElementById('link');
document.getElementById('share').onclick = () => { link.hidden = false; link.value = location.origin + '/#room=abc'; link.focus(); link.select(); };
</script></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page));
	origin = await new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
});
after(async () => {
	await browser?.close();
	server.closeAllConnections();
	server.close();
});

test("a step's focus names a field's link to the page without the origin the page was served from", async () => {
	const explored = await explore(browser, defaultEnv(origin), '/', VIEWPORTS[0]!);
	const share = explored.journeys.find((j) => j.steps.length === 1 && j.steps[0]!.action === 'click' && j.steps[0]!.target.name === 'Share');
	assert.ok(share, JSON.stringify(explored.journeys.map((j) => j.name)));
	const focus = share.expected[0]!.focus;
	assert.ok(focus.includes('/#room=abc'), focus);
	assert.ok(!focus.includes(origin), focus);
});
