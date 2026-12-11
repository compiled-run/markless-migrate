// How long a notification stayed, as convert records it: on the page's still clock, the page's own timer's time.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { openPage } from '../src/check/browser.ts';
import { loadPage } from '../src/check/infrastructure.ts';
import { VIEWPORTS } from '../src/check/types.ts';
import { captureEnv } from '../src/convert/capture-env.ts';
import { recordNotification } from '../src/convert/toggles.ts';

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser.close());

// A button that puts a notice in a live region and takes it away 1200 ms later, as a toast's own timer does.
const html = `<!doctype html><body><div aria-live="polite" id="region"></div><button id="b">Save</button>
<script>
document.getElementById('b').addEventListener('click', () => {
	const notice = document.createElement('div');
	notice.textContent = 'Saved';
	document.getElementById('region').append(notice);
	setTimeout(() => notice.remove(), 1200);
});
</script></body>`;

test("a notification's lifetime is the page's own timer's, exactly, however long the machine took to see it go", async () => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
	try {
		await loadPage(page, `${origin}/`);
		const note = await recordNotification(page, () => page.click('#b').then(() => true), { sig: 'button||Save', nth: 0 });
		assert.ok(note, 'the notice is recorded');
		assert.equal(note.ms, 1200);
		assert.match(note.html, /Saved/);
	} finally {
		await context.close();
		server.close();
	}
});
