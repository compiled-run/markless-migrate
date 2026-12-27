// A contact's page, the controls beside and in its notes, step by step on both sides: the status and what its choices look like, the tags'
// menu and dialog as they close, a note's own buttons while its form's list is open, a press beside a list in a dialog, the search's recent contacts.
//   node deploy/atomic-crm/tools/contact-show.mjs [http://127.0.0.1:47360] [case,case]
import { both } from './both.mjs';

const CONTACT = '/contacts/17/show';
const plain = (html) => html.replace(/<!--.*?-->/g, '').replace(/<svg.*?<\/svg>/g, '');
const focus = (page) => page.evaluate(() => `${document.activeElement.getAttribute('role') ?? document.activeElement.localName} ${(document.activeElement === document.body ? '' : document.activeElement.textContent).trim().slice(0, 20)}`);
/** What a popup shows, frame by frame as it closes. */
const film = (page) =>
	page.evaluate(() => {
		window.film = [];
		const from = performance.now();
		const look = () => {
			const popup = document.querySelector('[role=dialog], [role=menu]');
			const save = popup && [...popup.querySelectorAll('button')].find((b) => /Save/.test(b.textContent));
			const now = popup ? `${popup.offsetHeight} px "${popup.innerText.replace(/\s+/g, ' ').slice(0, 60)}"${save ? ` Save ${save.disabled ? 'off' : 'on'}` : ''}${popup.hasAttribute('data-closed') ? ', closing' : ''}` : 'gone';
			if (now !== window.film.at(-1)) window.film.push(now);
			if (performance.now() - from < 900) requestAnimationFrame(look);
		};
		look();
	});

await both({
	async status({ page, go, say, writes }) {
		const status = page.locator('main [role=combobox]:visible').last();
		for (const name of ['None', 'Hot', 'Cold']) {
			await go(CONTACT);
			await status.click();
			await page.waitForTimeout(400);
			if (name === 'None') say(plain(await page.getByRole('listbox').evaluate((e) => [...e.querySelectorAll('[role=option]')].map((o) => o.firstElementChild.innerHTML).join('\n'))));
			await page.getByRole('option', { name }).first().click();
			await page.waitForTimeout(600);
			say(name, writes, await status.innerText(), await status.evaluate((e) => getComputedStyle(e).color));
		}
	},
	async 'a note’s status'({ page, go, say }) {
		await go(CONTACT);
		await page.getByRole('button', { name: 'Show options' }).click();
		await page.waitForTimeout(500);
		say(await focus(page), await page.getByRole('button', { name: 'Show options' }).count());
		await page.locator('main form [role=combobox]:visible').first().click();
		await page.waitForTimeout(400);
		say(await page.getByRole('option').allInnerTexts(), plain(await page.getByRole('option').first().evaluate((o) => o.firstElementChild.innerHTML)));
	},
	async 'tag picked'({ page, go, say, writes }) {
		await go(CONTACT);
		await page.getByRole('button', { name: 'Add tag' }).click();
		await page.waitForTimeout(500);
		await film(page);
		await page.getByRole('menuitem', { name: 'manager' }).click();
		await page.waitForTimeout(1000);
		say(await page.evaluate(() => window.film), writes);
	},
	async 'new tag closed'({ page, go, say }) {
		for (const how of ['Escape', 'outside', 'cross']) {
			await go(CONTACT);
			await page.getByRole('button', { name: 'Add tag' }).click();
			await page.waitForTimeout(500);
			await page.getByRole('menuitem', { name: 'Create new tag' }).click();
			await page.waitForTimeout(600);
			await film(page);
			if (how === 'Escape') await page.keyboard.press('Escape');
			else if (how === 'cross') await page.locator('[data-slot=dialog-close]:visible').click();
			else await page.mouse.click(6, 500);
			await page.waitForTimeout(1000);
			say(how, await page.evaluate(() => window.film), await focus(page));
		}
	},
	async 'tab in the tags’ menu'({ page, go, say }) {
		await go(CONTACT);
		await page.getByRole('button', { name: 'Add tag' }).click();
		await page.waitForTimeout(500);
		for (const key of ['Tab', 'Tab']) {
			await page.keyboard.press(key);
			await page.waitForTimeout(400);
			say(key, await focus(page), await page.getByRole('menu').count());
		}
	},
	async 'beside a list in a dialog'({ page, go, say }) {
		for (const where of ['in the dialog', 'beside it']) {
			await go(CONTACT);
			await page.getByRole('button', { name: 'Add task' }).click();
			await page.waitForTimeout(600);
			await page.getByRole('dialog').getByRole('combobox').last().click();
			await page.waitForTimeout(500);
			const title = await page.locator('[role=dialog] h2').boundingBox();
			await page.mouse.click(...(where === 'beside it' ? [6, 500] : [title.x + 5, title.y + 5]));
			await page.waitForTimeout(600);
			say(where, await page.getByRole('dialog').count(), await page.getByRole('listbox').count());
		}
	},
	async 'a note’s buttons'({ page, go, say }) {
		const shown = () => page.locator('[aria-label="Edit note"]').evaluateAll((l) => l.map((e) => getComputedStyle(e).visibility));
		await go(CONTACT);
		await page.locator('[aria-label="Edit note"]').nth(1).hover({ force: true });
		await page.locator('[aria-label="Edit note"]').nth(1).click();
		await page.waitForTimeout(400);
		await page.getByRole('button', { name: 'Show options' }).last().click();
		await page.waitForTimeout(400);
		say('its form', await shown());
		await page.locator('form').last().getByRole('combobox').click();
		await page.waitForTimeout(500);
		say('its list', await shown());
		await page.keyboard.press('Escape');
		await page.waitForTimeout(400);
		say('closed', await shown());
		await page.mouse.move(5, 5);
		await page.waitForTimeout(200);
		say('left', await shown());
	},
	async 'recent contacts'({ page, go, say }) {
		await go(CONTACT);
		await page.keyboard.press('Meta+k');
		await page.waitForTimeout(900);
		say(await page.getByRole('option').allInnerTexts());
	},
});
