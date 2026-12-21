import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { readReaction, watchReaction } from '../src/check/journeys.ts';

// React puts a `javascript:` placeholder into a form's action and rewrites its text on a later render (a checkbox that
// makes the form render again). The control's own state is the step's only visible change. (The checker marks the
// control it used with data-markless-migrate-used.)
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Form action placeholder</title></head><body>
<main><form id="f" action="javascript:throw new Error('short')"><button id="box" type="button" role="checkbox" aria-checked="false" data-markless-migrate-used>Remember</button>
<input name="username"></form><form id="g" action="/one"><button id="move" type="button" data-markless-migrate-used>Move</button></form></main>
<script>
document.getElementById('box').onclick = (e) => {
	e.currentTarget.setAttribute('aria-checked', 'true');
	document.getElementById('f').setAttribute('action', "javascript:throw new Error('a longer message')");
};
document.getElementById('move').onclick = () => document.getElementById('g').setAttribute('action', '/two');
</script>
</body></html>`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
});

test("a framework's javascript: form action placeholder rewritten during a step changes no region of the page", async () => {
	const tab = await browser.newPage();
	try {
		await tab.setContent(page);
		await tab.evaluate(watchReaction);
		await tab.click('#box');
		await tab.waitForTimeout(300);
		const read = await tab.evaluate(readReaction);
		assert.deepEqual(read.affected, []);
	} finally {
		await tab.close();
	}
});

test('a form whose action moves to another address during a step is still a changed region', async () => {
	const tab = await browser.newPage();
	try {
		await tab.setContent(page);
		await tab.evaluate(watchReaction);
		await tab.click('#move');
		await tab.waitForTimeout(300);
		const read = await tab.evaluate(readReaction);
		assert.ok(read.affected.length > 0, JSON.stringify(read));
	} finally {
		await tab.close();
	}
});
