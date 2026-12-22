// A control in a wrapper with display: contents (one that only listens for events): the wrapper takes no part in the layout and has no
// box, so the box the control sits in is the one around it, as when the control is in that box itself.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { installParity } from '../src/check/control-parity-page.ts';

const page = (inner: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Contents</title></head><body>
<main><section><div style="width: 300px; height: 80px">${inner}</div></section></main></body></html>`;
const BUTTON = '<button type="button" style="width: 100px; height: 30px">Change</button>';

let browser: Browser;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
});

async function parentOf(html: string): Promise<unknown> {
	const tab = await browser.newPage();
	try {
		await tab.setContent(html);
		await tab.evaluate(installParity);
		return await tab.evaluate(() => (globalThis as unknown as { __markless_migrate_parity__: { controls(): { name: string; parent?: unknown }[] } }).__markless_migrate_parity__.controls().find((c) => c.name === 'Change')?.parent);
	} finally {
		await tab.close();
	}
}

test('the box a control sits in is found past wrappers with display: contents', async () => {
	assert.deepEqual(await parentOf(page(BUTTON)), { w: 300, h: 80 });
	assert.deepEqual(await parentOf(page(`<div style="display: contents"><span style="display: contents">${BUTTON}</span></div>`)), { w: 300, h: 80 });
});

test('a control straight in main, in such a wrapper or not, has no box to compare', async () => {
	const bare = `<!doctype html><html lang="en"><head><title>Bare</title></head><body><main><span style="display: contents">${BUTTON}</span></main></body></html>`;
	assert.equal(await parentOf(bare), undefined);
});
