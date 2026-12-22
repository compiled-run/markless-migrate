import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { readReaction, watchReaction } from '../src/check/journeys.ts';

// Rendering again, React writes a text area's text anew and a reset list's rows are built again, equal to those taken out.
const page = `<!doctype html><html lang="en"><head><title>Equal</title><style>[data-tone="loud"] { color: red }</style></head><body><main><form><textarea aria-label="Text">Words</textarea>
<ul><li style="color:red"><input aria-label="One" value="1"></li><li><input aria-label="Two" value="2"></li></ul></form>
<button id="text" type="button">Text</button><button id="rows" type="button">Rows</button><button id="marks" type="button">Marks</button><button id="state" type="button">State</button><button id="styled" type="button">Styled</button><button id="other" type="button">Other</button></main>
<script>
const area = document.querySelector('textarea'), list = document.querySelector('ul');
document.getElementById('text').onclick = () => area.replaceChildren('Words');
const build = (values) => { for (const li of [...list.children]) li.remove(); for (const [name, value] of values) { const li = document.createElement('li'); if (name === 'One') li.style.color = 'red'; li.innerHTML = '<input aria-label="' + name + '" value="' + value + '">'; list.append(li); } };
document.getElementById('rows').onclick = () => build([['One', 1], ['Two', 2]]);
document.getElementById('marks').onclick = () => { build([['One', 1], ['Two', 2]]); for (const el of list.querySelectorAll('input')) { el.setAttribute('data-form', Math.random()); } area.setAttribute('data-form', Math.random()); list.children[0].append(document.createComment(' ')); };
document.getElementById('styled').onclick = () => area.setAttribute('data-tone', 'loud');
document.getElementById('state').onclick = () => { build([['One', 1], ['Two', 2]]); list.children[0].setAttribute('data-state', 'closed'); };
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
	assert.deepEqual(await step('#marks'), [], 'a mark the library keeps for itself is nothing a visitor meets');
});

test('a row replaced by another, or by one without what was typed in it, still changes its list', async () => {
	assert.ok((await step('#other')).length > 0);
	assert.ok((await step('#rows', 'typed')).length > 0);
	assert.ok((await step('#state')).length > 0, 'a state is a change');
	assert.ok((await step('#styled')).length > 0, 'so is a mark a stylesheet reads');
});
