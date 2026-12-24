// A select whose list stays in the page, hidden, after it was first opened (Base UI) opens and closes as one whose list is drawn
// anew each time: what is told of a press is the same for both.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { readReaction, watchReaction } from '../src/check/journeys.ts';

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser.close());

const LIST = '<div role="presentation" data-open="" style="position: absolute; top: 40px"><div role="listbox"><div role="option" aria-selected="true" data-highlighted="">Ten</div><div role="option" aria-selected="false">Fifty</div></div></div>';
/** `kept`: closed, the list is hidden and its states are taken off; it is placed and marked again as it opens. */
const page = (kept: boolean) => `<!doctype html><html lang="en"><title>Page</title><main><button role="combobox" aria-expanded="false">Size</button><p>Text</p></main><div id="portal">${kept ? LIST.replace('data-open=""', 'hidden').replace(' data-highlighted=""', '').replace('40px', '0px') : ''}</div><script>
	const button = document.querySelector('button'), portal = document.getElementById('portal');
	button.onclick = () => {
		const open = button.getAttribute('aria-expanded') !== 'true';
		button.setAttribute('aria-expanded', String(open));
		${
			kept
				? `const popup = portal.firstElementChild, option = popup.querySelector('[role=option]');
		if (open) popup.removeAttribute('hidden'), popup.setAttribute('data-open', ''), popup.style.top = '40px', option.setAttribute('data-highlighted', '');
		else popup.hidden = true, popup.removeAttribute('data-open'), popup.style.top = '0px', option.removeAttribute('data-highlighted');`
				: `portal.innerHTML = open ? ${JSON.stringify(LIST)} : '';`
		}
	};
</script></html>`;

/** What each of two presses is told to change. */
async function told(html: string) {
	const tab = await browser.newPage();
	await tab.setContent(html);
	const out = [];
	for (let i = 0; i < 2; i++) {
		await tab.evaluate(watchReaction);
		await tab.click('button');
		await tab.waitForTimeout(100);
		const { changes, affected } = await tab.evaluate(readReaction);
		out.push({ changes, affected });
	}
	await tab.close();
	return out;
}

test('opened and closed, a list kept hidden changes what one drawn anew does', async () => {
	const anew = await told(page(false));
	assert.match(anew[0]!.changes.join(), /combobox aria-expanded: false → true/);
	assert.deepEqual(await told(page(true)), anew);
});

test('a state that changes in a list that stays open is still told', async () => {
	const tab = await browser.newPage();
	await tab.setContent(`<!doctype html><html lang="en"><title>Page</title><main>${LIST}<button>Next</button></main><script>document.querySelector('button').onclick = () => document.querySelectorAll('[role=option]')[1].setAttribute('aria-selected', 'true');</script></html>`);
	await tab.evaluate(watchReaction);
	await tab.click('button');
	await tab.waitForTimeout(100);
	const { changes, affected } = await tab.evaluate(readReaction);
	await tab.close();
	assert.deepEqual(changes, ['option "Fifty" aria-selected: false → true']);
	assert.deepEqual(affected, ['listbox in main']);
});
