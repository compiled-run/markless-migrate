import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { readReaction, watchReaction } from '../src/check/journeys.ts';

// A dialog whose picture a framework renders from markup: "Again" sets the same markup once more (new nodes, equal to the old),
// "Other" sets different markup. "Twice" sets the same markup two times in the step (as a component that renders twice does);
// "Flash" shows other markup and then the same again, so something else stood there for a moment.
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Equal copy</title></head><body>
<main><button id="again" type="button">Again</button><button id="other" type="button">Other</button><button id="twice" type="button">Twice</button><button id="flash" type="button">Flash</button>
<div role="dialog" aria-label="Share"><div id="picture"><svg viewBox="0 0 10 10" width="40" height="40"><rect width="10" height="10" fill="black"></rect></svg></div></div></main>
<script>
const picture = document.getElementById('picture');
const markup = picture.innerHTML;
document.getElementById('again').onclick = () => (picture.innerHTML = markup);
document.getElementById('other').onclick = () => (picture.innerHTML = markup.replace('black', 'white'));
document.getElementById('twice').onclick = () => {
	picture.innerHTML = markup;
	picture.innerHTML = markup;
};
document.getElementById('flash').onclick = () => {
	picture.innerHTML = markup.replace('black', 'white');
	picture.innerHTML = markup;
};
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

test('markup set again as it was (new nodes equal to the old) changes no region', async () => {
	assert.deepEqual(await press('again'), []);
});

test('markup set to something else still changes its region', async () => {
	assert.deepEqual(await press('other'), ['dialog "Share"']);
});

test('markup set again as it was twice in one step changes no region', async () => {
	assert.deepEqual(await press('twice'), []);
});

test('other markup that stood for a moment before the same markup again still changes its region', async () => {
	assert.deepEqual(await press('flash'), ['dialog "Share"']);
});
