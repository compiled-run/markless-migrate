// What a deletion that can be undone shows on both sides, at once and after Undo: contacts ticked in the list, a contact, a
// company, a deal, a note and a tag from their pages; with "Select all" and the keys on the trigger of an open menu. Every
// deletion is undone, and the original's writes are stopped in the browser: nothing is changed there.
//   node deploy/atomic-crm/tools/deletes.mjs
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
const browser = await chromium.launch();
const range = (page) => page.evaluate(() => (document.querySelector('main')?.innerText.match(/\d+-\d+ of \d+/) ?? ['no range'])[0]);
const names = (page) => page.evaluate(() => [...document.querySelectorAll('a[href*="/contacts/"][href$="/show"]')].slice(0, 2).map((a) => a.textContent.trim().slice(0, 14)).join(', '));
const focus = (page) => page.evaluate(() => (document.activeElement === document.body ? 'body' : (document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent).trim().slice(0, 40)));
const undo = async (page) => {
	await page.getByRole('button', { name: 'Undo' }).first().click();
	await page.waitForTimeout(1200);
};
const list = async (page) => `${await range(page)}; ${await names(page)}`;
const tick = async (page, n) => {
	for (let i = 0; i < n; i++) await page.locator('main [role="checkbox"]').nth(i).click();
};
const count = (locator) => async (page) => `${await locator(page).count()} shown`;
const notes = count((page) => page.locator('main').getByText(/added a note/));
const CASES = {
	'select all': async (page, go) => {
		await go('/contacts');
		await tick(page, 1);
		await page.getByRole('button', { name: 'Select all' }).click();
		await page.waitForTimeout(1200);
		return `${await page.getByText('items selected').textContent()}; button ${await page.getByRole('button', { name: 'Select all' }).count()}; focus ${await focus(page)}`;
	},
	'select all, filtered': async (page, go) => {
		await go(`/contacts?filter=${encodeURIComponent('{"status":"hot"}')}&order=ASC&page=1&perPage=10&sort=first_name`);
		await tick(page, 1);
		await page.getByRole('button', { name: 'Select all' }).click();
		await page.waitForTimeout(1200);
		return page.getByText('items selected').textContent();
	},
	'three contacts': async (page, go) => {
		await go('/contacts');
		await tick(page, 3);
		await page.getByRole('button', { name: 'Delete' }).click();
		await page.waitForTimeout(1200);
		const gone = await list(page);
		await undo(page);
		return `${gone} | ${await list(page)}`;
	},
	'a contact': async (page, go) => {
		await go('/contacts/446');
		await page.getByRole('button', { name: 'Delete' }).click();
		await page.waitForTimeout(1200);
		const gone = await list(page);
		await undo(page);
		return `${gone} | ${await list(page)}`;
	},
	'a company': async (page, go) => {
		await go('/companies/52');
		await page.getByRole('button', { name: 'Delete' }).last().click();
		await page.waitForTimeout(1200);
		const gone = await range(page);
		await undo(page);
		return `${gone} | ${await range(page)}`;
	},
	'a deal': async (page, go) => {
		const deals = async () => `${await page.locator('[data-rfd-draggable-id]').count()} deals`;
		await go('/deals/1');
		await page.getByRole('button', { name: 'Delete' }).click();
		await page.waitForTimeout(1200);
		const gone = await deals();
		await undo(page);
		return `${gone} | ${await deals()}`;
	},
	'a note': async (page, go) => {
		await go('/contacts/446/show');
		const before = await notes(page);
		const note = page.locator('main').getByText(/added a note/).first();
		await note.hover();
		await page.getByRole('button', { name: 'Delete note' }).first().click({ force: true });
		await page.waitForTimeout(1200);
		const gone = await notes(page);
		await undo(page);
		return `${before} | ${gone} | ${await notes(page)}`;
	},
	'a tag': async (page, go) => {
		await go('/settings');
		const tags = async () => `${await page.locator('#tags').getByRole('button', { name: 'Edit' }).count()} tags`;
		await page.locator('#tags').getByRole('button', { name: 'Delete' }).first().click();
		await page.waitForTimeout(1200);
		const gone = await tags();
		await undo(page);
		return `${gone} | ${await tags()}`;
	},
};
for (const [name, route, trigger] of [['the sort menu', '/contacts', '[data-slot="dropdown-menu-trigger"]:has-text("Sort by")'], ['rows per page', '/contacts', '[data-slot="select-trigger"]'], ['the board\'s managers', '/deals', '[role="combobox"]']])
	CASES[`keys on the open trigger, ${name}`] = async (page, go) => {
		await go(route);
		const on = page.locator(trigger).first();
		const open = () => page.locator('[data-slot="dropdown-menu-content"], [data-slot="select-content"], [data-slot="popover-content"]').filter({ visible: true }).count();
		const out = [];
		for (const key of ['ArrowDown', 'ArrowUp', 'Escape']) {
			if (!(await open())) await on.click();
			await page.waitForTimeout(300);
			await on.focus();
			await page.keyboard.press(key);
			await page.waitForTimeout(400);
			out.push(`${key}: open ${await open()}, focus ${await focus(page)}`);
		}
		return out.join('; ');
	};
const seen = {};
for (const [side, origin] of [['old', 'http://localhost:47350/#'], ['new', 'http://127.0.0.1:47360']]) {
	for (const [name, run] of Object.entries(CASES)) {
		const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
		page.setDefaultTimeout(8000);
		page.on('dialog', (d) => void d.accept());
		if (side === 'old') await page.route('**/rest/v1/**', (r) => (['GET', 'HEAD', 'OPTIONS'].includes(r.request().method()) || /\/rpc\//.test(r.request().url()) ? r.continue() : r.abort()));
		await page.goto(`${origin}/login`);
		await page.getByLabel('Email').fill('janedoe@atomic.dev');
		await page.getByLabel('Password').fill('atomic-crm-demo');
		await page.getByRole('button', { name: 'Sign in' }).click();
		await page.waitForURL((u) => !/login/.test(u.href));
		const go = async (path) => {
			await page.goto(origin + path);
			await page.reload();
			await page.waitForLoadState('networkidle');
		};
		(seen[name] ??= {})[side] = await run(page, go).catch((error) => String(error).slice(0, 220));
		await page.context().close();
	}
}
let bad = 0;
for (const [name, { old, new: neu }] of Object.entries(seen)) {
	if (old !== neu) bad++;
	console.log(old === neu ? `same ${name}: ${old}` : `DIFFERENT ${name}\n  - ${old}\n  + ${neu}`);
}
console.log(`${Object.keys(seen).length - bad} of ${Object.keys(seen).length} the same`);
await browser.close();
process.exit(bad ? 1 : 0);
