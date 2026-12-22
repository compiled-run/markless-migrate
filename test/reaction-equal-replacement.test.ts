import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { readReaction, watchReaction } from '../src/check/journeys.ts';

// Rendering again, React writes a text area's text anew and a reset list's rows are built again, equal to those taken out.
const page = `<!doctype html><html lang="en"><head><title>Equal</title></head><body><main><form><textarea aria-label="Text">Words</textarea>
<ul><li><input aria-label="One" value="1"></li><li><input aria-label="Two" value="2"></li></ul></form>
<button id="text" type="button">Text</button><button id="rows" type="button">Rows</button><button id="other" type="button">Other</button></main>
<script>
const area = document.querySelector('textarea'), list = document.querySelector('ul');
document.getElementById('text').onclick = () => area.replaceChildren('Words');
const build = (values) => { for (const li of [...list.children]) li.remove(); for (const [name, value] of values) { const li = document.createElement('li'); li.innerHTML = '<input aria-label="' + name + '" value="' + value + '">'; list.append(li); } };
document.getElementById('rows').onclick = () => build([['One', 1], ['Two', 2]]);
document.getElementById('other').onclick = () => build([['One', 1], ['Three', 3]]);
</script></body></html>`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
});

const step = async (button: string, typed?: string) => {
	const tab = await browser.newPage();
	try {
		await tab.setContent(page);
		if (typed) await tab.getByLabel('Two').fill(typed);
		await tab.evaluate(watchReaction);
		await tab.click(button);
		await tab.waitForTimeout(300);
		return (await tab.evaluate(readReaction)).affected;
	} finally {
		await tab.close();
	}
};

test('children taken out and equal ones put in their places change no region of the page', async () => {
	assert.deepEqual(await step('#text'), []);
	assert.deepEqual(await step('#rows'), []);
});

test('a row replaced by another, or by one without what was typed in it, still changes its list', async () => {
	assert.ok((await step('#other')).length > 0);
	assert.ok((await step('#rows', 'typed')).length > 0);
});
