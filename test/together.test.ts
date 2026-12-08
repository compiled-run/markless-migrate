import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import { together } from '../src/check/together.ts';

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(async () => {
	await browser?.close();
});

test('parts run in the page in order, in one round trip, and one that throws gives its own fallback', async () => {
	const page = await browser.newPage();
	try {
		await page.setContent('<p>One</p><p>Two</p>');
		const out = await together(page, [
			[() => document.querySelectorAll('p').length, undefined, -1],
			[(tag: string) => document.body.append(document.createElement(tag)), 'section', 'unused'],
			[() => document.querySelectorAll('section').length, undefined, -1],
			[() => { throw new Error('no'); }, undefined, 'fallback'],
			[async (n: number) => n * 2, 21, 0],
		]);
		assert.deepEqual(out, [2, undefined, 1, 'fallback', 42]);
	} finally {
		await page.close();
	}
});

test('when the joined call fails as a whole, each part is sent on its own', async () => {
	let calls = 0;
	const page = {
		evaluate: async (fn: unknown, arg: unknown) => {
			calls++;
			if (typeof fn === 'string') throw new Error('Execution context was destroyed');
			return (fn as (a: unknown) => unknown)(arg);
		},
	} as unknown as Page;
	const out = await together(page, [
		[(n: number) => n + 1, 1, 0],
		[() => { throw new Error('no'); }, undefined, 'fallback'],
	]);
	assert.deepEqual(out, [2, 'fallback']);
	assert.equal(calls, 3);
});
