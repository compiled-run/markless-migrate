// A control named by its content is named by what is shown of it: initials kept beside a loaded picture, hidden, are in no name,
// as the browser has it.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { readPage } from '../src/check/collect.ts';
import { readReaction, watchReaction } from '../src/check/journeys.ts';

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser.close());

async function names(body: string): Promise<(string | undefined)[]> {
	const page = await browser.newPage();
	await page.route('http://site.test/', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="en"><title>Page</title><main>${body}</main></html>` }));
	await page.goto('http://site.test/');
	const read = await readPage(page, { origin: 'http://site.test', full: true });
	await page.close();
	return read.elements.filter((e) => e.role === 'button').map((e) => e.name);
}

test('text that is not rendered is in no name', async () => {
	assert.deepEqual(await names('<button><span hidden>J</span><i>*</i> Menu</button><button><span style="display: none">K</span></button>'), ['* Menu', '']);
	assert.deepEqual(await names('<button>J</button>'), ['J'], 'shown, it is the name');
});

test('text in an element without a box of its own still shows, and is', async () => {
	assert.deepEqual(await names('<button><span style="display: contents">Save</span></button>'), ['Save']);
});

test('nor in the name a change is told by after a press', async () => {
	const changes = async (inside: string) => {
		const page = await browser.newPage();
		await page.setContent(`<!doctype html><html lang="en"><title>Page</title><main><button>Search</button><button id="user">${inside}</button></main><script>document.getElementById('user').onclick = (e) => e.currentTarget.setAttribute('aria-expanded', 'true');</script></html>`);
		await page.evaluate(watchReaction);
		await page.click('#user');
		await page.waitForTimeout(100);
		const read = await page.evaluate(readReaction);
		await page.close();
		return read.changes;
	};
	const picture = '<img alt="" width="20" height="20">';
	assert.deepEqual(await changes(`${picture}<span hidden>J</span>`), await changes(picture), 'the initials not shown change nothing');
	assert.match((await changes('<span>J</span>')).join(), /button "J" aria-expanded/, 'shown, they are the name');
});

test('nor in the name of what it labels: a menu named by its button', async () => {
	const menu = async (inside: string) => {
		const page = await browser.newPage();
		await page.setContent(`<!doctype html><html lang="en"><title>Page</title><main><button id="user">${inside}</button><div role="menu" aria-labelledby="user"><div role="menuitem" tabindex="-1">Profile</div></div></main><script>document.getElementById('user').onclick = () => document.querySelector('[role=menuitem]').setAttribute('data-highlighted', '');</script></html>`);
		await page.evaluate(watchReaction);
		await page.click('#user');
		await page.waitForTimeout(100);
		const read = await page.evaluate(readReaction);
		await page.close();
		return read.affected.filter((name) => name.startsWith('menu') && !name.startsWith('menuitem'));
	};
	const picture = '<img alt="" width="20" height="20">';
	assert.deepEqual(await menu(`${picture}<span hidden>J</span>`), await menu(picture), 'the initials not shown name nothing');
	assert.deepEqual(await menu('<span>J</span>'), ['menu "J" in main'], 'shown, they name the menu');
});

test('a label that is hidden itself still names, with all its text', async () => {
	assert.deepEqual(await names('<span id="l" hidden>Close <b>it</b></span><button aria-labelledby="l">x</button>'), ['Close it']);
});
