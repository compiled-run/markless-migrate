// A region is blank in a frame when nothing of it is on show: not when the page being left stands hidden beside the next one.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { armThemeFrames, blankFrames, readThemeFrames, themeFrameRecorder } from '../src/check/swap-frames.ts';

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser.close());

const WORDS = 'words of the page '.repeat(40);

/** The blank frames of a swap done by `swap`, which gets the main shown and the text of the next. */
async function blank(swap: string) {
	const page = await browser.newPage();
	await page.route('http://site.test/', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="en"><title>Page</title><main>${WORDS}</main></html>` }));
	await page.addInitScript(themeFrameRecorder);
	await page.goto('http://site.test/');
	await armThemeFrames(page);
	await page.evaluate(`(async () => {
		const frames = async (n) => { while (n--) await new Promise((done) => requestAnimationFrame(done)); };
		const left = document.querySelector('main');
		const next = document.createElement('main');
		next.textContent = 'next ' + left.textContent;
		await frames(3);
		${swap}
		await frames(3);
	})()`);
	const recording = await readThemeFrames(page);
	await page.close();
	return blankFrames(recording!);
}

test('the page left, emptied and hidden beside the next one, leaves no blank region', async () => {
	assert.equal(await blank(`left.after(next); left.hidden = true; left.textContent = ''; await frames(4); left.remove();`), undefined);
});

test('a region emptied, or hidden with nothing in its place, is blank', async () => {
	assert.deepEqual((await blank(`left.textContent = ''; await frames(4); left.replaceWith(next);`))?.regions, ['main1']);
	assert.deepEqual((await blank(`left.hidden = true; await frames(4); left.replaceWith(next);`))?.regions, ['main1']);
});
