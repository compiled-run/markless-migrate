import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { readReaction, watchReaction } from '../src/check/journeys.ts';

// "Load" asks for a lazy module as a bundler's preload helper does, a <link rel="modulepreload"> added to the head; "Show" does
// that and also writes into the page.
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Head</title></head><body>
<main><button id="load" type="button">Load</button><button id="show" type="button">Show</button><section aria-label="Panel"><p id="text">Before</p></section></main>
<script>
const preload = () => { const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = '/chunk-' + Math.random().toString(36).slice(2) + '.js'; document.head.append(l); };
document.getElementById('load').onclick = preload;
document.getElementById('show').onclick = () => { preload(); document.getElementById('text').textContent = 'After'; };
</script>
</body></html>`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
});

async function press(id: string): Promise<readonly string[]> {
	const tab = await browser.newPage();
	try {
		await tab.setContent(page);
		await tab.evaluate(watchReaction);
		await tab.click(`#${id}`);
		await tab.waitForTimeout(200);
		return (await tab.evaluate(readReaction)).affected;
	} finally {
		await tab.close();
	}
}

test("a link a step adds to the document's head (a lazy module's preload) changes no region of the page", async () => {
	assert.deepEqual(await press('load'), []);
});

test('what the step writes into the page beside it still changes its region', async () => {
	assert.deepEqual(await press('show'), ['region "Panel" in main']);
});
