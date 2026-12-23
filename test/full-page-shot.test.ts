// A picture of the whole page is of the page as it stands: Chromium makes the window 1x1 for a moment to take it, and an app with a
// phone's layout of its own answered that and was photographed half drawn.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { PNG } from 'pngjs';
import { LAUNCH } from '../src/check/browser.ts';
import { fullPageShot } from '../src/check/full-page-shot.ts';

// Its rows are drawn again, empty, whenever it changes between its two layouts, and filled 200 ms later.
const page = `<!doctype html><html lang="en"><title>Page</title><body style="margin:0"><main style="height:2000px"></main><script>
const main = document.querySelector('main');
globalThis.drawn = 0;
const draw = () => { drawn++; main.style.background = '#fff'; setTimeout(() => (main.style.background = '#00f'), 200); };
matchMedia('(max-width: 700px)').addEventListener('change', draw);
main.style.background = '#00f';
</script></body></html>`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
});

test('taking a picture of the whole page does not make the page change its layout', async () => {
	const tab = await browser.newPage({ viewport: { width: 800, height: 600 } });
	await tab.setContent(page);
	for (let i = 0; i < 3; i++) {
		const png = PNG.sync.read(await fullPageShot(tab, { animations: 'disabled' }));
		assert.deepEqual([png.width, png.height], [800, 2000]);
		assert.deepEqual([...png.data.subarray(0, 4)], [0, 0, 255, 255], 'the page as it stood');
	}
	await tab.waitForTimeout(100);
	assert.equal(await tab.evaluate(() => (globalThis as unknown as { drawn: number }).drawn), 0);
});

test('and the page goes on working after it', async () => {
	const tab = await browser.newPage({ viewport: { width: 800, height: 600 } });
	await tab.setContent(page);
	await fullPageShot(tab);
	await tab.setViewportSize({ width: 600, height: 600 });
	await tab.waitForFunction(() => (globalThis as unknown as { drawn: number }).drawn === 1, undefined, { timeout: 3000 });
});
