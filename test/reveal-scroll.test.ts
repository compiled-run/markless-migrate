// A control is used at the scroll position a fresh load gives it, whatever was used before it: a popup placed by the
// room around its trigger opened upwards after another control's use and downwards on a page loaded again.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { VIEWPORTS } from '../src/check/types.ts';
import { captureReveals } from '../src/convert/reveal.ts';

// Each trigger adds a popup saying where the page was scrolled to; Escape takes it away. Scrolled to the first, the second shows too.
const page = (first: boolean) => `<!doctype html><html><body style="margin: 0"><main>
<div style="height: 2000px"></div>
${first ? '<button aria-haspopup="menu" aria-expanded="false" style="display: block; height: 30px">First</button>' : '<div style="height: 30px"></div>'}
<div style="height: 250px"></div>
<button aria-haspopup="menu" aria-expanded="false" style="display: block; height: 30px">Second</button>
<div style="height: 2000px"></div>
</main><script>
for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => {
	b.setAttribute('aria-expanded', 'true');
	document.body.insertAdjacentHTML('beforeend', '<div role="menu">' + b.textContent + ' at ' + Math.round(scrollY) + '</div>');
});
addEventListener('keydown', (e) => {
	if (e.key !== 'Escape') return;
	for (const b of document.querySelectorAll('button')) b.setAttribute('aria-expanded', 'false');
	document.querySelector('[role="menu"]')?.remove();
});
</script></body></html>`;

test('a control is used where a fresh load scrolls to it, whatever was used before', async () => {
	const server = createServer((request, res) => void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(request.url === '/both')));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const dir = await mkdtemp(join(tmpdir(), 'mm-reveal-scroll-'));
	const browser = await chromium.launch();
	try {
		const second = async (route: string) => {
			const { reveals } = await captureReveals(browser, `http://127.0.0.1:${(server.address() as AddressInfo).port}`, route, dir, [VIEWPORTS[0]!]);
			return /Second at \d+/.exec(JSON.stringify(reveals))?.[0];
		};
		const [alone, after] = [await second('/alone'), await second('/both')];
		assert.match(alone ?? '', /Second at [1-9]\d+/);
		assert.equal(after, alone);
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});
