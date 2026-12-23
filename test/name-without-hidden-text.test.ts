// A control named by its content is named by what is shown of it: initials kept beside a loaded picture, hidden, are in no name,
// as the browser has it.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { readPage } from '../src/check/collect.ts';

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
