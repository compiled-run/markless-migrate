import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { readReaction, watchReaction } from '../src/check/journeys.ts';

// Rendering again after a save, React writes its inline scripts' text anew and takes its loader scripts out of the body:
// nothing a visitor sees. The control's own state is the step's only visible change.
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Script rewrites</title></head><body>
<main><button id="save" type="button" aria-pressed="false" data-markless-migrate-used>Save</button>
<button id="add" type="button">Add</button><span><button id="send" type="button">Send</button></span></main>
<script id="env">window.ENV = { mode: 'one' }</script><script id="loader">window.loaded = true</script>
<script>
document.getElementById('save').onclick = (e) => {
	e.currentTarget.setAttribute('aria-pressed', 'true');
	document.getElementById('env').textContent = "window.ENV = { mode: 'two' }";
	document.getElementById('loader').remove();
};
document.getElementById('send').onclick = (e) => { const input = document.createElement('input'); e.currentTarget.before(input); input.remove(); };
document.getElementById('add').onclick = () => {
	document.getElementById('loader')?.remove();
	document.body.append(Object.assign(document.createElement('p'), { textContent: 'Added' }));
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

const step = async (button: string) => {
	const tab = await browser.newPage();
	try {
		await tab.setContent(page);
		await tab.evaluate(watchReaction);
		await tab.click(button);
		await tab.waitForTimeout(300);
		return await tab.evaluate(readReaction);
	} finally {
		await tab.close();
	}
};

test("a script's text rewritten and a script taken out during a step change no region of the page", async () => {
	assert.deepEqual((await step('#save')).affected, []);
});

test('an input put in and taken out within a step changes no region of the page', async () => {
	assert.deepEqual((await step('#send')).affected, []);
});

test('content put in beside a script taken out is still a change of the page', async () => {
	const read = await step('#add');
	assert.ok(read.affected.length > 0, JSON.stringify(read));
});
