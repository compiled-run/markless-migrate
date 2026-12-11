// The document convert records: the scripts and resource hints a framework adds to its head as its code loads are in the
// order of their addresses, so two loads that answered in another order record the same document.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { canonicalDocument } from '../src/convert/capture.ts';

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser.close());

const head = (order: string[]) => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/b.css">${order.join('')}<link rel="stylesheet" href="/a.css"><script>window.inline = 1</script></head><body><p>x</p></body></html>`;
const loaders = ['<script src="/c.js"></script>', '<link rel="preload" href="/a.woff2" as="font">', '<script src="/b.js"></script>'];

test('two loads whose chunks answered in another order record the same document; stylesheets and inline scripts keep their places', async () => {
	const page = await browser.newPage();
	try {
		const read = async (order: string[]) => {
			await page.setContent(head(order));
			return page.evaluate(canonicalDocument);
		};
		const one = await read(loaders);
		const two = await read([...loaders].reverse());
		assert.equal(one, two);
		const tags = [...one.matchAll(/<(script|link)\b[^>]*?(?:src|href)="([^"]+)"/g)].map((m) => m[2]);
		assert.deepEqual(tags, ['/b.css', '/a.woff2', '/b.js', '/c.js', '/a.css'], 'the loaders in address order, in the places loaders held; each stylesheet where it was');
		assert.match(one, /<script>window.inline = 1<\/script><\/head>/, 'an inline script stays last');
		assert.match(await page.evaluate(() => document.head.innerHTML), /\/c\.js[\s\S]*\/a\.woff2[\s\S]*\/b\.js/, 'the live page is left as it was');
	} finally {
		await page.close();
	}
});
