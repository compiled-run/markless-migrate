import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { replay } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A theme switch whose page colour fades over 1.5 s, longer than a step's settle waits for, and one whose fade starts a frame
// after the class lands (`transition: all` set on <html> by the next frame's script, as a theme library does).
const page = (late: boolean) => `<!doctype html><html lang="en"><head><title>Theme</title><style>
html { background: rgb(255, 255, 255); color: rgb(0, 0, 0); ${late ? '' : 'transition: background-color 1.5s linear, color 1.5s linear;'} }
html.dark { background: rgb(20, 20, 20); color: rgb(240, 240, 240) }
body { background: transparent }
</style></head><body><main><h1>Theme</h1><button onclick="${late ? "document.documentElement.classList.add('dark'); requestAnimationFrame(() => document.documentElement.style.transition = 'all 1.5s linear')" : "document.documentElement.classList.add('dark')"}">Dark</button></main></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(req.url === '/late')));
	origin = await new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
});
after(async () => {
	await browser?.close();
	server.closeAllConnections();
	server.close();
});

for (const route of ['/', '/late']) {
	test(`a step's page colour is read once its fade has ended, not part way (${route === '/' ? 'a fade on the class' : 'a fade set a frame late'})`, async () => {
		const [result] = await replay(browser, defaultEnv(origin), route, VIEWPORTS[0]!, { name: 'dark', steps: [{ action: 'click', target: { role: 'button', name: 'Dark', nth: 0 } }] });
		assert.ok(result, 'the step ran');
		assert.ok(result.state?.includes('page background: rgb(255, 255, 255) → rgb(20, 20, 20)'), JSON.stringify(result.state));
		assert.ok(result.state?.includes('page text colour: rgb(0, 0, 0) → rgb(240, 240, 240)'), JSON.stringify(result.state));
	});
}
