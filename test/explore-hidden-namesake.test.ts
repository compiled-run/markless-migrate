import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { explore, replayAll } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A clickable labelled "Minimap" that toggles a panel, and, earlier in the document, a closed submenu kept in the page (display:
// none) holding an item of the same name, as a port keeps what the original mounts only when opened.
const page = (hiddenCopy: boolean) => `<!doctype html><html lang="en"><head><title>Board</title></head><body><main><h1>Board</h1>
${hiddenCopy ? '<div style="display:none"><div onclick="void 0">Minimap</div></div>' : ''}
<div id="toggle" style="cursor:pointer">Minimap</div><p id="state">closed</p></main><script>
document.getElementById('toggle').addEventListener('click', () => { const s = document.getElementById('state'); s.textContent = s.textContent === 'closed' ? 'open' : 'closed'; });
</script></body></html>`;

let browser: Browser;
const servers: Server[] = [];
const serve = async (html: string) => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html));
	servers.push(server);
	return new Promise<string>((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
};
before(async () => {
	browser = await chromium.launch();
});
after(async () => {
	await browser?.close();
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

test('a hidden namesake earlier in the page does not move which clickable a journey uses: the one explored is the one replayed', async () => {
	const old = await serve(page(false));
	const next = await serve(page(true));
	const explored = await explore(browser, defaultEnv(old), '/', VIEWPORTS[0]!);
	const journey = explored.journeys.find((j) => j.steps.length === 1 && j.steps[0]!.target.name === 'Minimap');
	assert.ok(journey, JSON.stringify(explored.journeys.map((j) => j.name)));
	const [steps] = await replayAll(browser, defaultEnv(next), '/', VIEWPORTS[0]!, [journey]);
	assert.equal(steps?.[0]?.failed, undefined, JSON.stringify(steps?.[0]));
	assert.ok(steps![0]!.added.some((l) => l.includes('open')), JSON.stringify(steps![0]));
});
