import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { explore } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A modal as many libraries draw it: a full-screen backdrop that closes it on a press, and the dialog's content over its centre.
const page = `<!doctype html><html lang="en"><head><title>Help</title><style>
#modal{position:fixed;inset:0} #backdrop{position:absolute;inset:0;background:rgba(0,0,0,.3)} #content{position:absolute;left:20%;top:20%;width:60%;height:60%;background:#fff}
</style></head><body><main><h1>Board</h1><button id="open" type="button">Help</button></main><script>
document.getElementById('open').onclick = () => {
	const modal = document.createElement('div');
	modal.id = 'modal';
	modal.setAttribute('role', 'dialog');
	modal.setAttribute('aria-label', 'Help');
	modal.innerHTML = '<div id="backdrop"></div><div id="content"><h2>Help</h2><p>Shortcuts</p></div>';
	modal.querySelector('#backdrop').addEventListener('click', () => modal.remove());
	document.body.append(modal);
};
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

test("a dialog's backdrop under its content is covered by the click outside, not left unexercised", async () => {
	const explored = await explore(browser, defaultEnv(origin), '/', VIEWPORTS[0]!);
	const backdrop = explored.elements.find((e) => /clickable <div> #1 in dialog/.test(e.element));
	assert.ok(backdrop, JSON.stringify(explored.elements.map((e) => e.element)));
	assert.ok(backdrop.by && !backdrop.reason, JSON.stringify(backdrop));
});
