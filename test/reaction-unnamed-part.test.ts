// A part of a control with no role or name of its own (the box of an arrow in a select's trigger) that changes a state: it is named by the
// control it is in, so a page with other wrappers elsewhere reads the same; two such parts of one control stay two.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { readReaction, watchReaction } from '../src/check/journeys.ts';

const page = (elsewhere: string, parts = 1) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Parts</title></head><body>
<main><p>${elsewhere}</p><button id="more" type="button" role="combobox" aria-label="Rows"><span>25</span>${'<span aria-hidden="true" class="part">v</span>'.repeat(parts)}</button></main>
<script>document.getElementById('more').onclick = (e) => { for (const s of e.currentTarget.querySelectorAll('.part')) s.setAttribute('data-popup-open', ''); };</script>
</body></html>`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
});

async function changes(html: string): Promise<string[]> {
	const tab = await browser.newPage();
	try {
		await tab.setContent(html);
		await tab.evaluate(watchReaction);
		await tab.click('#more');
		await tab.waitForTimeout(100);
		return (await tab.evaluate(readReaction)).changes;
	} finally {
		await tab.close();
	}
}

test('a part without a role or name is named by the control it is in, whatever else the page holds', async () => {
	const line = 'span in combobox "Rows" data-popup-open: (none) → ';
	assert.deepEqual(await changes(page('Total')), [line]);
	assert.deepEqual(await changes(page('<span>Total</span> <span>of all</span>')), [line]);
});

test('two such parts of one control are two changes', async () => {
	assert.equal((await changes(page('Total', 2))).length, 2);
});
