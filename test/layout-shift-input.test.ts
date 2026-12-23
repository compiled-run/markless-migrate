import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { extraShift } from '../src/check/journeys-compare.ts';
import { readReaction, watchReaction, type StepResult } from '../src/check/journeys.ts';

// A button that pushes the page down by a 300 px banner, at once on a click, or later from a timer no input started.
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shift</title></head><body style="margin:0">
<main><button id="go" type="button">Show banner</button><p style="height:600px">Content</p></main>
<script>
const banner = () => document.querySelector('main').prepend(Object.assign(document.createElement('div'), { style: 'height:300px', textContent: 'Banner' }));
document.getElementById('go').onclick = banner;
window.later = (ms) => setTimeout(banner, ms);
</script></body></html>`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
});

const twoFrames = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 100))));

test("a layout shift right after a click adds nothing to the step's layout shift score, as Chrome leaves it out of CLS (hadRecentInput); it is kept beside the score, and the jump is still read", async () => {
	const tab = await browser.newPage({ viewport: { width: 800, height: 600 } });
	try {
		await tab.setContent(page);
		await tab.evaluate(twoFrames);
		await tab.evaluate(watchReaction);
		await tab.click('#go');
		await tab.evaluate(twoFrames);
		const read = await tab.evaluate(readReaction);
		assert.equal(read.shift.score, 0);
		assert.ok(read.shift.invited! > 0.1, `invited ${read.shift.invited}`);
		assert.deepEqual([read.shift.x, read.shift.y], [0, 300]);
	} finally {
		await tab.close();
	}
});

test('a layout shift with no input before it counts in the score', async () => {
	const tab = await browser.newPage({ viewport: { width: 800, height: 600 } });
	try {
		await tab.setContent(page);
		await tab.evaluate(twoFrames);
		await tab.evaluate(watchReaction);
		await tab.evaluate(() => (window as unknown as { later: (ms: number) => void }).later(0));
		await tab.evaluate(twoFrames);
		const read = await tab.evaluate(readReaction);
		assert.ok(read.shift.score > 0.1, `score ${read.shift.score}`);
	} finally {
		await tab.close();
	}
});

const moved = (shift: { score: number; invited?: number; x: number; y: number }) => ({ reaction: { shift } }) as unknown as StepResult;

// Results that arrive about 500 ms after the last key make the same move on both pages, inside the window on one run and outside it on another.
test('a shift both pages make is no difference when it falls outside the input window on the new page alone', () => {
	const inside = moved({ score: 0, invited: 0.107, x: 0, y: 0 });
	const outside = moved({ score: 0.107, x: 0, y: 0 });
	assert.equal(extraShift([inside, inside], outside), undefined);
	assert.equal(extraShift([outside, inside], outside), undefined);
});

test('a shift the old page never makes, or a larger one, is still a difference', () => {
	const still = moved({ score: 0, x: 0, y: 0 });
	assert.ok(extraShift([still, still], moved({ score: 0.107, x: 0, y: 0 })));
	assert.ok(extraShift([moved({ score: 0, invited: 0.05, x: 0, y: 0 })], moved({ score: 0.107, x: 0, y: 0 })));
	assert.ok(extraShift([moved({ score: 0, invited: 0.107, x: 0, y: 0 })], moved({ score: 0.107, x: 0, y: 300 })));
});
