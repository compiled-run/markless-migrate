import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { readReaction, watchReaction } from '../src/check/journeys.ts';

// React sets a controlled input's name and type again on every keystroke, the name through an empty one: the page shows
// and holds what it did. Its answer (the results) comes 250 ms later.
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Same values</title></head><body>
<main><input id="q" name="q" type="search" data-markless-migrate-used><p id="out">All</p></main>
<script>
const q = document.getElementById('q');
q.addEventListener('input', () => {
	q.setAttribute('name', ''); q.setAttribute('type', 'search'); q.setAttribute('name', 'q');
	setTimeout(() => (document.getElementById('out').textContent = 'One'), 250);
});
</script></body></html>`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
});

test('an attribute written again with the value it had is not the page answering', async () => {
	const tab = await browser.newPage();
	try {
		await tab.setContent(page);
		await tab.evaluate(watchReaction);
		await tab.fill('#q', 'one');
		await tab.waitForTimeout(600);
		const read = await tab.evaluate(readReaction);
		assert.ok(read.answeredMs !== undefined && read.answeredMs >= 200, String(read.answeredMs));
	} finally {
		await tab.close();
	}
});
