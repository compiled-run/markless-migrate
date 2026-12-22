// The deals board's filter by manager on both sides: the picker of an administrator (choose, choose another, clear, the chosen one again), its company filter,, the
// switch "Only deals I manage" of someone else (on, by its label, off, by the keyboard). Compares the deals shown and the address.
//   node deploy/atomic-crm/tools/board-filters.mjs
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
const browser = await chromium.launch();
const USERS = { admin: 'janedoe@atomic.dev', member: 'anibal.corkery37@hotmail.com' };
const pick = (name) => async (page) => {
	await page.getByRole('combobox', { name: 'Account manager' }).click();
	await page.getByRole('option', { name }).click();
};
const STEPS = {
	admin: [['nothing chosen', async () => {}], ['Lori Feest', pick('Lori Feest')], ['Liam Gutmann', pick('Liam Gutmann')], ['cleared', (page) => page.getByRole('button', { name: 'Clear value' }).click()], ['Me', pick('Jane Doe')], ['the same again', pick('Jane Doe')], ['a company', async (page) => {
		await page.getByRole('button', { name: 'Add filter' }).click();
		await page.getByRole('menuitemcheckbox', { name: 'Company' }).click();
		await page.getByRole('combobox', { name: 'Company' }).click();
		await page.getByPlaceholder('Search...').fill('Kub');
		await page.getByRole('option', { name: 'Dibbert - Kub' }).click();
	}], ['the same company again', async (page) => {
		await page.getByRole('combobox', { name: 'Company' }).click();
		await page.getByRole('option', { name: 'Dibbert - Kub' }).click();
	}]],
	member: [['off', async () => {}], ['on', (page) => page.getByRole('switch').click()], ['off by its label', (page) => page.getByText('Only deals I manage').click()], ['on by the space bar', async (page) => (await page.getByRole('switch').focus(), page.keyboard.press('Space'))], ['after a reload', (page) => page.reload()], ['off again', (page) => page.getByRole('switch').click()]],
};
const seen = {};
for (const [side, origin] of [['old', 'http://localhost:47350/#'], ['new', 'http://127.0.0.1:47360']])
	for (const [role, email] of Object.entries(USERS)) {
		const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
		page.setDefaultTimeout(8000);
		await page.goto(`${origin}/login`);
		await page.getByLabel('Email').fill(email);
		await page.getByLabel('Password').fill('atomic-crm-demo');
		await page.getByRole('button', { name: 'Sign in' }).click();
		await page.waitForURL((u) => !/login/.test(u.href));
		await page.goto(`${origin}/deals`);
		for (const [name, step] of STEPS[role]) {
			let result;
			try {
				await step(page);
				await page.waitForLoadState('networkidle');
				await page.waitForTimeout(700);
				result = await page.evaluate(() => {
					const deals = [...document.querySelectorAll('main [data-slot="card"]')].map((c) => c.textContent.trim()).filter((t) => /\$/.test(t));
					const on = document.querySelector('[role="switch"]')?.getAttribute('aria-checked') ?? document.querySelector('[role="combobox"]')?.textContent.trim();
					return `${deals.length} deals, ${on}, ${decodeURIComponent(location.href).match(/filter=(\{[^&]*\})/)?.[1] ?? 'no filter'} #${deals.join('').length}`;
				});
			} catch (error) {
				result = String(error).slice(0, 120);
			}
			((seen[`${role}, ${name}`] ??= {})[side] = result);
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
