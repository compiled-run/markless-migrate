// Between two uses the pointer rests in the corner: left on the control it used, the next control's scroll brought
// /examples/dashboard's chart under it, and whether the chart heard of it, and closed its open tooltip, was chance.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { captureToggles } from '../src/convert/toggles.ts';

// Scrolled to the second control, the chart fills the window but for its edge.
const PAGE = `<!doctype html><html><body style="margin: 0"><main>
<div style="height: 400px; padding: 300px 0 0 300px"><button aria-pressed="false">First</button></div>
<div style="padding: 0 40px"><div id="chart" style="height: 1600px"></div></div>
<div style="padding: 0 0 20px 300px"><button aria-pressed="false">Second</button></div>
<script>
for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')));
document.getElementById('chart').addEventListener('mouseenter', () => fetch('/entered'));
</script></main></body></html>`;

test('a scroll to the next control brings nothing under the pointer', async () => {
	let entered = 0;
	const server = createServer((request, res) => {
		if (request.url === '/entered') entered++;
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(request.url === '/' ? PAGE : '');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const dir = await mkdtemp(join(tmpdir(), 'mm-toggles-pointer-'));
	const browser = await chromium.launch();
	try {
		const { groups } = await captureToggles(browser, `http://127.0.0.1:${(server.address() as AddressInfo).port}`, '/', dir);
		assert.deepEqual(groups.map((g) => g.controls[0]!.sig), ['button||First', 'button||Second']);
		assert.equal(entered, 0);
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});
