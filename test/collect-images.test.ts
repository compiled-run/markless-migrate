import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { readPage } from '../src/check/collect.ts';
import { loadedPictures } from '../src/check/media.ts';

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(async () => {
	await browser?.close();
});

const DOT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

async function images(body: string) {
	const page = await browser.newPage();
	try {
		await page.setContent(`<!doctype html><html lang="en"><title>Page</title><body>${body}</body></html>`, { waitUntil: 'load' });
		return (await readPage(page, { origin: 'http://127.0.0.1', full: false })).images.map((i) => ({ alt: i.alt, broken: i.broken }));
	} finally {
		await page.close();
	}
}

test('an <img> with no address and no room on the page is not an image, so the ones after it keep their numbers', async () => {
	const face = `<img alt="face" src="${DOT}">`;
	assert.deepEqual(await images(`<img hidden alt="preview">${face}`), [{ alt: 'face', broken: false }]);
	assert.deepEqual(await images(`<div style="display:none"><img src="" alt="preview"></div>${face}`), [{ alt: 'face', broken: false }]);
});

test('an <img> with no address that takes room, and a hidden one with an address, are still counted', async () => {
	assert.equal((await images('<img alt="photo" width="40" height="40">')).length, 1);
	assert.equal((await images(`<img hidden alt="face" src="${DOT}">`)).length, 1);
	assert.equal((await images(`<picture hidden><source srcset="${DOT}"><img alt="face"></picture>`)).length, 1);
});

test('nor is it among the pictures read once all have loaded', async () => {
	const page = await browser.newPage();
	try {
		await page.setContent(`<!doctype html><html lang="en"><title>Page</title><body><img hidden alt="preview"><img alt="face" src="${DOT}"></body></html>`, { waitUntil: 'load' });
		assert.deepEqual((await page.evaluate(loadedPictures, 1000)).map((p) => p.naturalWidth), [1]);
	} finally {
		await page.close();
	}
});
