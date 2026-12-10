// The checker's own waits inside a frozen page (a fallback timeout while it waits for idle work, images, a scroll step) run on the
// checker's timer, never the page's: the page's still clock moves when one of its timers fires, so a fallback that fired on a busy
// machine (a step that took longer) would move the clock and every later reading with it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';

test("the checker's own waits in the page (the idle barrier's fallback) never move the page's still clock", { timeout: 120_000 }, async () => {
	const { freezePage, DEFAULT_FREEZE } = await import('../src/check/freeze.ts');
	const { keepCheckerTimer } = await import('../src/check/settle.ts');
	const { idleBarrier } = await import('../src/check/idle.ts');
	const browser = await chromium.launch();
	try {
		const context = await browser.newContext();
		await context.addInitScript(keepCheckerTimer);
		await context.addInitScript(freezePage, { time: DEFAULT_FREEZE.time, seed: DEFAULT_FREEZE.seed });
		const page = await context.newPage();
		await page.setContent('<p>still</p>');
		const before = await page.evaluate(() => Date.now());
		await idleBarrier(page);
		// Its 1.5 s fallback has had time to fire.
		await page.waitForTimeout(1800);
		assert.equal(await page.evaluate(() => Date.now()), before);
	} finally {
		await browser.close();
	}
});
