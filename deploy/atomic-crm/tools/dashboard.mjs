// The dashboard's tasks and dialogs, and the form for a new user, step by step on both sides. Writes are held back and answered with
// nothing (both.mjs): a change not saved is not shown.
//   node deploy/atomic-crm/tools/dashboard.mjs [http://127.0.0.1:47360] [case,case]
import { both } from './both.mjs';

const focus = (page) =>
	page.evaluate(() => {
		const a = document.activeElement;
		return `${a.getAttribute('role') ?? a.localName} "${(a === document.body ? '' : (a.getAttribute('aria-label') ?? a.textContent)).trim().slice(0, 24)}"`;
	});
/** What a dialog looks like, frame by frame, for `ms`. */
const film = (page, selector = '[role=dialog]', ms = 700) =>
	page.evaluate(([selector, ms]) => {
		window.film = [];
		const from = performance.now();
		const look = () => {
			const popup = [...document.querySelectorAll(selector)].at(-1);
			const now = popup ? `${popup.offsetWidth}x${popup.offsetHeight}${popup.hasAttribute('data-closed') ? ', closing' : ''}` : 'gone';
			if (now !== window.film.at(-1)) window.film.push(now);
			if (performance.now() - from < ms) requestAnimationFrame(look);
		};
		look();
	}, [selector, ms]);
const filmed = async (page) => {
	await page.waitForTimeout(900);
	return page.evaluate(() => window.film);
};
const actions = (page) => page.getByRole('button', { name: 'task actions' }).first();
const task = (page) => actions(page).evaluate((b) => b.closest('.justify-between').innerText.replace(/\s+/g, ' '));

await both({
	async postpone({ page, go, say, writes }) {
		for (const name of ['Postpone to tomorrow', 'Postpone to next week']) {
			await go('/');
			const before = await task(page);
			await actions(page).click();
			await page.waitForTimeout(400);
			await page.getByRole('menuitem', { name }).click();
			await page.waitForTimeout(800);
			say(name, writes.map((w) => w.replace(/\d{4}-[^"]*/, '')), (await task(page)) === before, await focus(page));
		}
		await go('/');
		await page.locator('main [role=checkbox]').first().click();
		await page.waitForTimeout(800);
		say('ticked', writes.map((w) => w.replace(/\d{4}-[^"]*/, '')), await page.locator('main [role=checkbox]').first().getAttribute('aria-checked'));
	},
	async 'edit a task'({ page, go, say }) {
		for (const how of ['Escape', 'outside', 'cross']) {
			await go('/');
			await actions(page).click();
			await page.waitForTimeout(400);
			await page.getByRole('menuitem', { name: 'Edit' }).click();
			await page.waitForTimeout(900);
			await film(page);
			if (how === 'Escape') await page.keyboard.press('Escape');
			else if (how === 'cross') await page.locator('[data-slot=dialog-close]:visible').click();
			else await page.mouse.click(6, 500);
			say(how, await filmed(page), await focus(page));
		}
	},
	async 'a contact for a new task'({ page, go, say }) {
		for (const how of ['Escape', 'pick']) {
			await go('/');
			await page.getByRole('button', { name: 'Create task' }).click();
			await page.waitForTimeout(1200);
			await page.getByRole('combobox', { name: /Contact/ }).click();
			await page.waitForTimeout(900);
			if (how === 'Escape') say((await page.getByRole('option').nth(3).ariaSnapshot()).split('\n'));
			await film(page, '[data-slot=popover-content]');
			if (how === 'Escape') await page.keyboard.press('Escape');
			else await page.getByRole('option').nth(3).click();
			say(how, await filmed(page), await focus(page), await page.getByRole('dialog').count());
		}
	},
	async 'a new user'({ page, go, say, writes }) {
		const wrong = () => page.locator('main .text-destructive').allInnerTexts();
		const on = (n) => page.getByRole('switch').nth(n).getAttribute('aria-checked');
		await go('/sales/create');
		await page.locator('input[name=email]').fill('not an address');
		say('before it is sent', await wrong());
		await page.getByRole('button', { name: 'Save' }).click();
		await page.waitForTimeout(400);
		say('sent', await wrong(), await focus(page), await page.locator('main [data-error=true]').count());
		await page.locator('input[name=first_name]').pressSequentially('A');
		say('one letter', await wrong());
		await page.locator('input[name=last_name]').fill('   ');
		say('blanks', await wrong());
		await page.locator('input[name=email]').fill('a@b.co');
		say('an address', await wrong());
		await page.locator('input[name=first_name]').fill('');
		say('taken back', await wrong());
		await page.locator('input[name=first_name]').fill('Ann ');
		await page.getByText('Admin', { exact: true }).click();
		say('its words', await on(0), await on(1), await focus(page));
		await page.keyboard.press('Tab');
		await page.keyboard.press('Enter');
		say('Enter', await on(0), await on(1), await focus(page));
		await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 9000 }).catch(() => {});
		await page.getByRole('button', { name: 'Save' }).click();
		await page.waitForTimeout(800);
		say('answered with nothing', await page.locator('[data-sonner-toast]').allInnerTexts(), writes.map((w) => w.split(' ')[0]), await page.evaluate(() => (location.hash || location.pathname).replace('#', '')));
	},
	async 'a message after Enter'({ page, go, say }) {
		await go('/sales/create');
		await page.getByRole('button', { name: 'Save' }).focus();
		await page.evaluate(() => {
			window.film = [];
			let from;
			addEventListener('keydown', () => (from = performance.now()), { capture: true, once: true });
			const look = () => {
				const toast = document.querySelector('[data-sonner-toast]');
				if (from && toast) window.film.push([performance.now() - from, Number(getComputedStyle(toast).opacity)]);
				if (window.film.length < 40) requestAnimationFrame(look);
			};
			look();
		});
		await page.keyboard.press('Enter');
		await page.waitForTimeout(1200);
		const frames = await page.evaluate(() => window.film);
		say('there within 100 ms', frames[0]?.[0] < 100, 'fades in', frames.some(([, o]) => o > 0.05 && o < 0.95));
	},
});
