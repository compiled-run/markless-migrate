// A deal's dialog, its form and a new deal's, step by step on both sides: what stands around the dialog, where the focus is, the keys on
// the pickers and on their buttons, what an unanswered save leaves on the screen, what is sent.
//   node deploy/atomic-crm/tools/deal-dialogs.mjs [http://127.0.0.1:47360] [case,case]
import { both } from './both.mjs';

const DIALOG = '[role=dialog]';
const focus = (page) =>
	page.evaluate(() => {
		const a = document.activeElement;
		return a === document.body ? 'nowhere' : `${a.localName} ${a.getAttribute('name') ?? a.textContent.trim().slice(0, 20)}`;
	});
const where = (page) => page.url().replace(/.*\/deals/, '/deals');
const messages = async (page) => (await page.locator('[data-sonner-toast], [data-atomic-toaster] li').count()) + ' message';
const chosen = (page) => page.locator(`${DIALOG} [role=option][aria-selected=true]`).allInnerTexts();
/** What was sent: how, and which fields. */
const sent = (writes) => writes.filter((w) => !w.startsWith('error')).map((w) => w.split(' ')[0]);

await both({
	async around({ page, go, say }) {
		for (const path of ['/deals/30/show', '/deals/30', '/deals/create']) {
			await go(path);
			say(path, await focus(page));
			say(
				await page.locator('[data-slot=dialog-portal]:has([role=dialog])').evaluate((portal) =>
					[...portal.children]
						// (The port's sheet for a new contact waits there.)
						.filter((el) => el.style.display !== 'contents')
						.map((el) => `${el.localName} ${el.dataset.slot ?? ''} ${el.getAttribute('role')} ${el.getAttribute('aria-hidden')} ${el.tabIndex} ${getComputedStyle(el).position}`),
				),
			);
			// Let go of, the focus goes on from where it was.
			await page.evaluate(() => document.activeElement.blur());
			await page.waitForTimeout(200);
			await page.keyboard.press('Tab');
			say(await focus(page));
		}
	},
	async 'the company’s button'({ page, go, say }) {
		for (const key of ['Escape', 'ArrowDown', 'ArrowUp', ' ']) {
			await go('/deals/create');
			const button = page.getByRole('combobox', { name: 'Company' });
			await button.click();
			await page.waitForTimeout(600);
			await button.press(key);
			await page.waitForTimeout(500);
			say(key, where(page), await page.locator('[data-slot=popover-content]').count(), await focus(page));
		}
	},
	async 'several of a list'({ page, go, say }) {
		for (const at of [0, 1])
			for (const keys of [['ArrowUp'], ['ArrowDown'], ['Enter'], ['ArrowDown', 'ArrowDown', 'Enter', 'ArrowDown']]) {
				await go('/deals/create');
				const field = page.locator(`${DIALOG} input[role=combobox]`).nth(at);
				await field.focus();
				await page.waitForTimeout(600);
				const list = await field.evaluate((el) => document.getElementById(el.getAttribute('aria-controls'))?.getAttribute('role'));
				await page.evaluate(() => {
					window.came = 0;
					document.addEventListener('animationstart', () => window.came++, true);
				});
				for (const key of keys) {
					await page.keyboard.press(key);
					await page.waitForTimeout(500);
					say(at, key, list, await field.getAttribute('aria-activedescendant').then(Boolean), await chosen(page), await page.locator(`${DIALOG} [data-slot=badge]`).allInnerTexts(), await page.evaluate(() => window.came));
				}
			}
	},
	async 'back to where one was'({ page, go, say }) {
		const at = async () => {
			await page.waitForTimeout(900);
			return `${page.url().replace(/^https?:\/\/[^/]+(\/#)?/, '')} ${await page.locator(DIALOG).count()}`;
		};
		const toBoard = async () => {
			await go('/contacts');
			await page.getByRole('link', { name: 'Deals' }).first().click();
			await at();
		};
		await toBoard();
		await page.getByRole('link', { name: 'New Deal' }).click();
		say(await at());
		await page.getByRole('button', { name: 'Cancel' }).click();
		say(await at());
		await page.goBack();
		say(await at());
		await toBoard();
		await page.locator('[data-rfd-draggable-id="30"]').click();
		await at();
		await page.getByRole('link', { name: 'Edit' }).click();
		say(await at());
		await page.getByRole('button', { name: 'Cancel' }).click();
		say(await at());
		await page.goBack();
		say(await at());
	},
	async 'a field missing'({ page, go, say }) {
		for (const name of ['', 'x']) {
			await go('/deals/create');
			if (name) await page.locator(`${DIALOG} input[name=name]`).fill(name);
			await page.getByRole('button', { name: 'Save' }).click();
			await page.waitForTimeout(400);
			say(name, await focus(page), await page.locator(`${DIALOG} form p`).allInnerTexts(), await messages(page));
		}
	},
	async 'saved, unanswered'({ page, go, say, writes }) {
		await go('/deals/create');
		await page.locator(`${DIALOG} input[name=name]`).fill('x');
		await page.getByRole('combobox', { name: 'Company' }).click();
		await page.waitForTimeout(700);
		await page.getByRole('option').first().click();
		await page.waitForTimeout(300);
		await page.getByRole('button', { name: 'Save' }).click();
		await page.waitForTimeout(900);
		say(where(page), sent(writes), await messages(page), await focus(page), await page.locator(DIALOG).count());
		await go('/deals/30');
		await page.locator(`${DIALOG} input[name=name]`).fill('y');
		await page.getByRole('button', { name: 'Save' }).click();
		await page.waitForTimeout(900);
		say(where(page), writes.filter((w) => !w.startsWith('error')), await messages(page), await focus(page));
		// Not saved, so the board behind has it as it was.
		say(await page.locator('[data-rfd-draggable-id="30"]').innerText());
		await go('/deals/30/show');
		await page.getByRole('button', { name: 'Archive' }).click();
		await page.waitForTimeout(900);
		say(where(page), sent(writes), await page.locator('[data-sonner-toast], [data-atomic-toaster] li').allInnerTexts(), await focus(page));
	},
	async notes({ page, go, say, writes }) {
		await go('/deals/30/show');
		await page.locator(`${DIALOG} textarea`).first().fill('hello');
		await page.getByRole('button', { name: 'Add this note' }).click();
		await page.waitForTimeout(900);
		say(sent(writes), await messages(page), await focus(page), await page.locator(`${DIALOG} textarea`).first().inputValue());
		await go('/deals/30/show');
		const note = page.locator(`${DIALOG} >> text=You added a note`).nth(1);
		await note.hover();
		await page.getByRole('button', { name: 'Edit note' }).first().click();
		await page.waitForTimeout(500);
		await page.getByRole('button', { name: 'Update note' }).click();
		await page.waitForTimeout(700);
		// As it was: nothing to send.
		say(sent(writes), await page.locator(`${DIALOG} textarea`).count(), await messages(page));
		// (A pointer that has not moved is not asked again by the browser what is under it.)
		await page.mouse.move(5, 5);
		await note.hover();
		await page.getByRole('button', { name: 'Edit note' }).first().click();
		await page.waitForTimeout(500);
		await page.locator(`${DIALOG} textarea`).last().fill('changed');
		await page.getByRole('button', { name: 'Update note' }).click();
		await page.waitForTimeout(700);
		// (That it failed is said by the port only.)
		say(writes.filter((w) => !w.startsWith('error')), await page.locator(`${DIALOG} textarea`).count());
	},
	async 'a narrower window'({ page, go, say }) {
		for (const path of ['/deals/30', '/deals/30/show', '/deals/create']) {
			await page.setViewportSize({ width: 1264, height: 768 });
			await go(path);
			for (const width of [600, 1264]) {
				await page.setViewportSize({ width, height: 768 });
				await page.waitForTimeout(900);
				say(path, width, await focus(page), await page.locator(DIALOG).count());
			}
		}
	},
	async 'the order of the badges'({ page, go, say }) {
		const badges = async (after) => say(after, (await page.locator(`${DIALOG} [data-slot=badge]`).allInnerTexts()).map((name) => name.split('\n')[0]));
		await go('/deals/30');
		await badges('loaded');
		const field = page.locator(`${DIALOG} input[role=combobox]`).first();
		await field.focus();
		await page.waitForTimeout(800);
		for (const n of [3, 0]) {
			await page.locator(`${DIALOG} [role=option]`).nth(n).click();
			await page.waitForTimeout(600);
			await badges(n);
		}
		for (const text of ['er', '', ' ']) {
			await field.fill(text);
			await page.waitForTimeout(1500);
			await badges(text);
			say((await page.locator(`${DIALOG} [role=option]`).last().innerText()).trim());
		}
	},
	async 'a list and its button, scrolled'({ page, go, say }) {
		await page.setViewportSize({ width: 1264, height: 720 });
		await go('/deals/30');
		const button = page.getByRole('combobox', { name: 'Company' });
		await button.click();
		await page.waitForTimeout(600);
		for (const by of [0, 40, 80, 400, -400]) {
			await page.locator('[data-slot=dialog-content]').first().evaluate((el, by) => el.scrollBy(0, by), by);
			await page.waitForTimeout(400);
			say(by, await page.evaluate(() => {
				const [button, list] = ['[role=dialog] button[role=combobox]', '[data-slot=popover-content]'].map((s) => document.querySelector(s));
				return [Math.round(list.getBoundingClientRect().top - button.getBoundingClientRect().top), list.dataset.side];
			}));
		}
		await page.setViewportSize({ width: 1264, height: 768 });
	},
	async 'Escape with a field’s list open'({ page, go, say }) {
		await go('/deals/30');
		await page.locator(`${DIALOG} input[role=combobox]`).first().click();
		await page.waitForTimeout(700);
		await page.evaluate(() => {
			window.came = [];
			document.addEventListener('animationstart', (event) => window.came.push(event.animationName), true);
		});
		await page.keyboard.press('Escape');
		await page.waitForTimeout(500);
		say(where(page), await page.evaluate(() => window.came.sort()));
	},
	async 'the words beside a switch'({ page, go, say }) {
		await go('/sales/2');
		await page.getByText('Admin', { exact: true }).last().click();
		await page.waitForTimeout(300);
		say(await page.evaluate(() => [document.activeElement.getAttribute('role'), document.activeElement.matches(':focus-visible'), document.activeElement.getAttribute('aria-checked')]));
		await page.keyboard.press('Space');
		await page.waitForTimeout(300);
		say(await page.evaluate(() => [document.activeElement.matches(':focus-visible'), document.activeElement.getAttribute('aria-checked')]));
	},
});
