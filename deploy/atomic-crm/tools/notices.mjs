// The messages at the foot of the page (sonner in the original, lib/toasts.ts in the port): how long one stays, what the pointer on it
// does, two at once, a swipe, Alt+T, Undo, and their colours in the dark.
//   node deploy/atomic-crm/tools/notices.mjs [http://127.0.0.1:47360] [case,case]
import { both } from './both.mjs';

const TOAST = '[data-sonner-toast]';
const CONTACT = '/contacts/17/show';
const send = async (page) => {
	const before = await page.locator(TOAST).count();
	await page.getByRole('button', { name: 'Add this note' }).click();
	await page.locator(TOAST).nth(before).waitFor();
};
/** Each change of the messages until `ms` after `from`, with its second. */
const watch = async ({ page, say }, name, ms, from) => {
	let last = '';
	while (Date.now() - from < ms) {
		const now = await page.evaluate((TOAST) => {
			const each = [...document.querySelectorAll(TOAST)].map((e) => [e.dataset.index, e.dataset.removed === 'true' && 'going', e.dataset.expanded === 'true' && 'fanned out', e.dataset.swipeOut === 'true' && `swiped ${e.dataset.swipeDirection}`, e.style.getPropertyValue('--offset'), e.style.getPropertyValue('--initial-height')].filter(Boolean).join(' '));
			return `${each.join(' | ') || 'none'}, focus ${document.activeElement.closest('[data-sonner-toaster]') ? 'in them' : document.activeElement.localName}`;
		}, TOAST);
		if (now !== last) say(name, `${Math.floor((Date.now() - from + 300) / 1000)} s:`, now);
		last = now;
		await page.waitForTimeout(40);
	}
};
const onto = async (page) => {
	const box = await page.locator(TOAST).first().boundingBox();
	await page.mouse.move(box.x + 100, box.y + 20);
	await page.mouse.move(box.x + 110, box.y + 22);
	return box;
};
const remove = (page) => page.locator('[aria-label="Delete note"]').first().evaluate((e) => e.click());

await both({
	async alone(t) {
		await t.go(CONTACT);
		await send(t.page);
		await watch(t, 'alone', 5000, Date.now());
	},
	async pointed(t) {
		await t.go(CONTACT);
		await send(t.page);
		const from = Date.now();
		await t.page.waitForTimeout(300);
		await onto(t.page);
		await watch(t, 'pointed at', 6000, from);
		await t.page.mouse.move(5, 5);
		await watch(t, 'left', 11000, from);
	},
	async two(t) {
		await t.go(CONTACT);
		await send(t.page);
		await t.page.waitForTimeout(700);
		await send(t.page);
		await t.page.waitForTimeout(700);
		await onto(t.page);
		t.say('fanned out', await t.page.locator(TOAST).evaluateAll((l) => l.map((e) => [e.dataset.expanded, e.style.getPropertyValue('--offset')])));
		await t.page.getByRole('button', { name: 'Close toast' }).first().click();
		await t.page.waitForTimeout(500);
		t.say('one closed', await t.page.locator(TOAST).evaluateAll((l) => l.map((e) => [e.dataset.index, e.dataset.expanded, e.style.getPropertyValue('--offset')])), await t.page.evaluate(() => document.activeElement.localName));
	},
	async swipe(t) {
		await t.go(CONTACT);
		await send(t.page);
		await t.page.waitForTimeout(700);
		const box = await onto(t.page);
		await t.page.mouse.down();
		await t.page.mouse.move(box.x + 110, box.y + 30, { steps: 4 });
		await t.page.waitForTimeout(400);
		await t.page.mouse.up();
		await t.page.waitForTimeout(400);
		t.say('a little', await t.page.locator(TOAST).count());
		await onto(t.page);
		await t.page.mouse.down();
		await t.page.mouse.move(box.x + 111, box.y + 90, { steps: 6 });
		await t.page.mouse.up();
		await t.page.waitForTimeout(60);
		t.say('far', await t.page.locator(TOAST).evaluateAll((l) => l.map((e) => [e.dataset.swipeOut, e.dataset.swipeDirection, e.dataset.removed])));
		await t.page.waitForTimeout(500);
		t.say('then', await t.page.locator(TOAST).count());
	},
	async keys(t) {
		await t.go(CONTACT);
		await send(t.page);
		await t.page.waitForTimeout(500);
		for (const key of ['Alt+t', 'Tab', 'Tab', 'Enter']) {
			await t.page.keyboard.press(key);
			await t.page.waitForTimeout(400);
			t.say(key, await t.page.evaluate((TOAST) => `${document.querySelectorAll(TOAST).length}, ${document.querySelector(TOAST)?.dataset.expanded}, focus ${document.activeElement.getAttribute('aria-label') ?? document.activeElement.localName}`, TOAST));
		}
	},
	async undo(t) {
		const notes = () => t.page.locator('[aria-label="Delete note"]').count();
		await t.go(CONTACT);
		await remove(t.page);
		await t.page.waitForTimeout(500);
		t.say('deleted', await notes());
		await t.page.getByRole('button', { name: 'Undo' }).click();
		await t.page.waitForTimeout(600);
		t.say('undone', await notes(), t.writes);
		await remove(t.page);
		await t.page.waitForTimeout(500);
		await t.page.getByRole('button', { name: 'Close toast' }).click();
		await t.page.waitForTimeout(600);
		// (Not how many notes: the original asks again, and the deletion was held back.)
		t.say('closed', t.writes.map((w) => w.split(' ')[0]));
	},
	async dark(t) {
		await t.go(CONTACT);
		await t.page.evaluate(() => localStorage.setItem('RaStoreCRM.theme', '"dark"'));
		await t.go(CONTACT);
		await send(t.page);
		await t.page.waitForTimeout(500);
		t.say(await t.page.locator(TOAST).evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color, getComputedStyle(e.querySelector('button')).backgroundColor]));
		await t.page.evaluate(() => localStorage.removeItem('RaStoreCRM.theme'));
	},
});
