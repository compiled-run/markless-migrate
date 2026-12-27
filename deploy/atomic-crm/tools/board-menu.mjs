// The deals board's "Add filter" menu on both sides: what it offers with and without a filter, a query saved under a name, used and
// removed again, and the keys on its button; the manager filter's list as it closes; the fields that take several choices; a contact form's
// switch and message.
//   node deploy/atomic-crm/tools/board-menu.mjs [http://127.0.0.1:47360] [case,case]
import { both } from './both.mjs';

const DEALS = '/deals';
const focus = (page) =>
	page.evaluate(() => {
		const a = document.activeElement;
		return `${a.getAttribute('role') ?? a.localName} "${(a === document.body ? '' : (a.getAttribute('aria-label') ?? a.textContent)).trim().slice(0, 24)}"`;
	});
const menu = async (page) => {
	await page.getByRole('button', { name: 'Add filter' }).click();
	await page.waitForTimeout(400);
	return (await page.getByRole('menu').innerText()).split('\n').filter(Boolean);
};
const item = async (page, name) => {
	await page.getByRole('menu').getByText(name, { exact: false }).click();
	await page.waitForTimeout(900);
};
const dialog = (page) => page.getByRole('dialog').evaluate((d) => [d.innerText.replace(/\s+/g, ' '), d.offsetWidth, d.offsetHeight]);
const kept = (page) => page.evaluate(() => localStorage.getItem('RaStoreCRM.deals.savedQueries'));
const address = (page) => page.evaluate(() => {
	const q = new URLSearchParams((location.hash.includes('?') ? location.hash : location.search).split('?')[1] ?? '');
	return Object.fromEntries([...q].sort());
});
const manager = (page) => page.getByRole('combobox', { name: /Account manager/ }).first();
const choose = async (page, name) => {
	await manager(page).click();
	await page.waitForTimeout(500);
	await page.getByRole('option', { name }).click();
	await page.waitForTimeout(900);
};
const fresh = async (page, go) => {
	await go(DEALS);
	await page.evaluate(() => {
		for (const key of ['RaStoreCRM.deals.savedQueries', 'RaStoreCRM.deals.listParams']) localStorage.removeItem(key);
		document.cookie = 'atomic_deals=; Path=/; Max-Age=0';
	});
	await go(DEALS);
};

await both({
	async menu({ page, go, say }) {
		await fresh(page, go);
		say('no filter', await menu(page), await focus(page));
		await page.keyboard.press('Escape');
		await page.waitForTimeout(300);
		await choose(page, 'Anibal Corkery');
		say('a manager', await menu(page), await focus(page));
		await item(page, 'Remove all filters');
		say('all removed', await address(page), await focus(page));
		say('then', await menu(page));
		await item(page, 'Categories');
		say('categories shown', await menu(page));
	},
	async queries({ page, go, say }) {
		await fresh(page, go);
		await choose(page, 'Anibal Corkery');
		await menu(page);
		await item(page, 'Save current query');
		say('dialog', await dialog(page), await focus(page));
		await page.keyboard.type('Mine');
		await page.keyboard.press('Escape');
		await page.waitForTimeout(400);
		say('escaped', await kept(page), await focus(page));
		await menu(page);
		await item(page, 'Save current query');
		say('again', await page.locator('#name').inputValue());
		await page.keyboard.press('Enter');
		await page.waitForTimeout(400);
		say('saved', await kept(page), await focus(page), await page.getByRole('dialog').count());
		say('menu', await menu(page));
		await item(page, 'Remove all filters');
		await choose(page, 'Cleora Gerhold');
		say('another', await menu(page));
		await item(page, 'Save current query');
		await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
		await page.waitForTimeout(400);
		say('without a name', await kept(page), await menu(page));
		await item(page, 'Mine');
		say('used', await address(page), await manager(page).innerText());
		say('menu', await menu(page));
		await item(page, 'Remove query');
		say('remove?', await dialog(page), await focus(page));
		await page.keyboard.press('Enter');
		await page.waitForTimeout(400);
		say('removed', await kept(page), await focus(page), await menu(page));
	},
	async 'keys on the button'({ page, go, say }) {
		await fresh(page, go);
		for (const filtered of [false, true]) {
			if (filtered) await choose(page, 'Anibal Corkery');
			await menu(page);
			await page.getByRole('button', { name: 'Add filter' }).press('ArrowDown');
			await page.waitForTimeout(400);
			say(filtered ? 'filtered' : 'plain', await focus(page), await page.getByRole('menu').count());
			await page.keyboard.press('ArrowDown');
			say('down', await focus(page));
			await page.keyboard.press('Escape');
			await page.waitForTimeout(400);
			say('escape', await focus(page), await page.getByRole('menu').count());
		}
	},
	async 'the manager’s list as it closes'({ page, go, say }) {
		await fresh(page, go);
		for (const how of ['Escape', 'outside']) {
			await manager(page).click();
			await page.waitForTimeout(500);
			await page.evaluate(() => {
				window.film = [];
				const from = performance.now();
				const look = () => {
					const popup = document.querySelector('[data-slot=popover-content]');
					const box = popup?.getBoundingClientRect();
					window.film.push(popup ? `${popup.offsetWidth}x${popup.offsetHeight} centre ${Math.floor((box.x + box.width / 2) / 4) * 4} ${[...popup.querySelectorAll('[role=option]')].filter((o) => o.checkVisibility()).length} options${/No matching/.test(popup.innerText) ? ', "No matching"' : ''}` : 'gone');
					if (performance.now() - from < 600) requestAnimationFrame(look);
				};
				look();
			});
			if (how === 'Escape') await page.keyboard.press('Escape');
			else await page.mouse.click(700, 600);
			await page.waitForTimeout(800);
			say(how, [...new Set(await page.evaluate(() => window.film))]);
		}
	},
	async 'the categories’ filter'({ page, go, say }) {
		await fresh(page, go);
		await menu(page);
		await item(page, 'Categories');
		const field = page.locator('main [cmdk-root] input');
		const look = async () => [await focus(page), await page.getByRole('option').allInnerTexts(), await page.locator('main [data-slot=badge]').allInnerTexts(), (await address(page)).filter ?? null];
		await field.click();
		await page.waitForTimeout(400);
		say('open', await look());
		await page.getByRole('option').nth(3).click();
		await page.waitForTimeout(900);
		say('one', await look());
		await page.getByRole('option').first().click();
		await page.waitForTimeout(900);
		say('two', await look());
		for (const text of ['de', ' ']) {
			await field.fill(text);
			await page.waitForTimeout(300);
			say(`"${text}"`, await look());
		}
		await field.fill('');
		await page.keyboard.press('Backspace');
		await page.waitForTimeout(900);
		say('backspace', await look());
		await page.getByRole('button', { name: 'Remove', exact: true }).first().click();
		await page.waitForTimeout(900);
		// (Not the address: with the last one taken out the original's board stays filtered by it, a fault of its own.)
		say('taken out', (await look()).slice(0, 3));
		await page.keyboard.press('Escape');
		await page.waitForTimeout(400);
		say('escape', (await look()).slice(0, 3));
	},
	async 'a deal’s categories and contacts'({ page, go, say }) {
		await go('/deals/create');
		const root = (n) => page.getByRole('dialog').locator('[cmdk-root]').nth(n);
		for (const n of [0, 1]) {
			const look = async () => [await root(n).getByRole('option').count(), (await root(n).locator('[data-slot=badge]').allInnerTexts()).length, await page.evaluate(() => document.activeElement.localName), await page.getByRole('dialog').count()];
			await root(n).locator('input[cmdk-input]').click();
			await page.waitForTimeout(700);
			say(n, 'open', await look());
			await root(n).getByRole('option').nth(1).click();
			await page.waitForTimeout(700);
			await root(n).getByRole('option').first().click();
			await page.waitForTimeout(700);
			say(n, 'two', await look());
			await page.keyboard.press('Backspace');
			await page.waitForTimeout(400);
			say(n, 'backspace', await look());
			await root(n).getByRole('button', { name: 'Remove' }).first().click();
			await page.waitForTimeout(400);
			say(n, 'taken out', await look());
		}
	},
	async 'a form’s switch'({ page, go, say }) {
		await go('/contacts/17');
		const on = page.getByRole('switch');
		const state = async () => [await on.getAttribute('aria-checked'), await focus(page), await on.evaluate((e) => e.matches(':focus-visible'))];
		await on.click();
		say('click', await state());
		await page.getByText('Has newsletter').click();
		say('its words', await state());
		for (const key of ['Enter', ' ', 'Enter']) {
			await page.keyboard.press(key);
			say(key === ' ' ? 'space' : key, await state());
		}
		say('named in the form', await page.locator('main form').first().evaluate((f) => [...new Set([...new FormData(f)].map(([name]) => name))].sort()));
	},
	async 'a message comes'({ page, go, say }) {
		await go('/contacts/17');
		await page.locator('input[name=first_name]').fill('');
		await page.evaluate(() => {
			window.film = [];
			new MutationObserver((_, observer) => {
				const toast = document.querySelector('[data-sonner-toast]');
				if (!toast) return;
				observer.disconnect();
				setTimeout(() => (window.film = toast.getAnimations().map((a) => a.transitionProperty).sort()), 80);
			}).observe(document.body, { childList: true, subtree: true });
		});
		await page.getByRole('button', { name: 'Save' }).click();
		await page.waitForTimeout(400);
		say(await page.evaluate(() => window.film));
	},
});
