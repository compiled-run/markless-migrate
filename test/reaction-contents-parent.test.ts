// A menu that closes by hiding its layer, where the layer's parent is a wrapper with display: contents (as a toolbar's dropdown
// wrapper is): the close changes the region the wrapper sits in, as a close that removes the layer from that wrapper does.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { readReaction, watchReaction } from '../src/check/journeys.ts';

const page = (close: 'remove' | 'hide') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Contents</title></head><body>
<main><section aria-label="Shapes"><div class="wrapper" style="display: contents"><button id="more" type="button" aria-expanded="true" data-markless-migrate-used="">More tools</button><div id="layer"><div role="menu"><div role="menuitem">Frame</div></div></div></div></section></main>
<script>document.getElementById('more').onclick = (e) => { e.currentTarget.setAttribute('aria-expanded', 'false'); const l = document.getElementById('layer'); ${close === 'remove' ? 'l.remove();' : "l.setAttribute('hidden', '');"} };</script>
</body></html>`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
});

for (const close of ['remove', 'hide'] as const) {
	test(`a layer closed by being ${close === 'remove' ? 'removed from' : 'hidden in'} a display: contents wrapper changes the region the wrapper is in`, async () => {
		const tab = await browser.newPage();
		try {
			await tab.setContent(page(close));
			await tab.evaluate(watchReaction);
			await tab.click('#more');
			await tab.waitForTimeout(300);
			const read = await tab.evaluate(readReaction);
			// The button is the control the step used (the check marks it): what it changed on itself is not the answer.
			assert.deepEqual(read.affected, ['region "Shapes" in main']);
		} finally {
			await tab.close();
		}
	});
}
