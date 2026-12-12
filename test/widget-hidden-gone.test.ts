import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { openSession, type Step } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A menu holding a popup button; Escape closes the menu with the popup. `unmount`: the menu's content leaves the page (as React
// renders it); otherwise it stays in the page, hidden (as a page that keeps its closed layers does).
const page = (unmount: boolean) => `<!doctype html><html lang="en"><head><title>Menu</title></head><body><main><h1>Board</h1>
<button id="menu" type="button" aria-expanded="false">Menu</button><div id="content" hidden></div></main><script>
const menu = document.getElementById('menu'), content = document.getElementById('content');
const fill = () => { content.innerHTML = '<button id="pick" type="button" aria-haspopup="dialog" aria-expanded="false">Background</button><div id="popup" role="dialog" aria-label="Colors" hidden><button type="button">Red</button></div>'; const pick = document.getElementById('pick'); pick.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pick.setAttribute('aria-expanded', 'true'); const p = document.getElementById('popup'); p.hidden = false; p.querySelector('button').focus(); } }); };
fill();
menu.onclick = () => { if (!content.firstChild) fill(); content.hidden = false; menu.setAttribute('aria-expanded', 'true'); };
addEventListener('keydown', (e) => { if (e.key !== 'Escape' || content.hidden) return; menu.setAttribute('aria-expanded', 'false'); content.hidden = true; ${unmount ? "content.replaceChildren();" : "document.getElementById('pick').setAttribute('aria-expanded', 'false'); document.getElementById('popup').hidden = true;"} menu.focus(); }, true);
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

const T = { role: 'button', name: 'Background', nth: 0 };
const steps: Step[] = [{ action: 'click', target: { role: 'button', name: 'Menu', nth: 0 } }, { action: 'key', key: 'Enter', target: T, focus: true }, { action: 'key', key: 'Escape', target: T }];

async function widgetAfterEscape(unmount: boolean): Promise<readonly string[] | undefined> {
	const session = await openSession(browser, defaultEnv(await serve(page(unmount))), '/', VIEWPORTS[0]!);
	try {
		let last;
		for (const step of steps) last = await session.run(step);
		return last?.widget;
	} finally {
		await session.close();
	}
}

test('a popup button its menu closes reads as gone whether the page removes it or keeps it hidden', async () => {
	assert.deepEqual(await widgetAfterEscape(true), ['the widget is gone']);
	assert.deepEqual(await widgetAfterEscape(false), ['the widget is gone']);
});
