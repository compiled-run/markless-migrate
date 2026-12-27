// Menus, selects and pickers by the keyboard, both sides: after each key, what is open, has the focus and is highlighted, and
// where the guards of the focus stand (Floating UI's, which a reader of the page's tab stops finds); not a
// dialog's, which the port does without.
//   node deploy/atomic-crm/tools/popup-keys.mjs [http://127.0.0.1:47360]
import { launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const SIDES = [process.env.OLD ?? 'http://localhost:47350/#', origin];
const KEYS = [['ArrowDown', 'ArrowDown', 'l', 's', 'p', 'End', 'Home', 'ArrowUp', 'Escape'], ['Tab', 'Escape'], ['ArrowDown', 'Shift+Tab', 'Escape'], ['Shift+Tab', 'Tab'], ['Shift+Tab', 'Shift+Tab']];
const CASES = [
	['theme', '/companies/52/show', (page) => page.getByRole('button', { name: 'Toggle theme' })],
	['user menu', '/companies/52/show', (page) => page.locator('header button').last()],
	['task menu', '/', (page) => page.getByRole('button', { name: 'task actions' }).first()],
	['sort', '/contacts', (page) => page.getByRole('button', { name: /Sort by/ })],
	['rows per page', '/contacts', (page) => page.locator('main [role=combobox]').last()],
	['a contact’s company', '/contacts/17', (page) => page.locator('button[role=combobox][aria-haspopup=dialog]').first()],
	['a deal’s company, in its dialog', '/deals/create', (page) => page.locator('[role=dialog] button[role=combobox][aria-haspopup=dialog]').first()],
	['a deal’s stage, in its dialog', '/deals/create', (page) => page.locator('[role=dialog] [data-slot=select-trigger]').first()],
];
const browser = await launch();
const pages = [];
for (const at of SIDES) {
	const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
	await page.goto(`${at}/login`);
	await page.locator('input[name=email]').fill('janedoe@atomic.dev');
	await page.locator('input[name=password]').fill('atomic-crm-demo');
	await page.waitForTimeout(400);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	pages.push(page);
}
const look = (page) =>
	page.evaluate(() => {
		const words = (el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const open = [...document.querySelectorAll('[role=menu],[role=listbox],[role=dialog]')].filter((el) => el.checkVisibility() && !el.closest('[data-closed]'));
		const has = document.activeElement;
		// The port draws a letter where a picture is missing, and has no Import.
		const name = words(has).length < 2 ? '' : words(has) === 'Import CSV' ? 'Export' : words(has).slice(0, 16);
		const guards = [...document.querySelectorAll('[data-base-ui-focus-guard]')].filter((el) => !el.closest('[data-base-ui-portal]')?.querySelector('[data-closed]') && ![el.previousElementSibling, el.nextElementSibling].some((next) => next?.matches('[data-slot=dialog-content]'))).map((el) => `${el.dataset.type ?? 'plain'} ${el.closest('[data-base-ui-portal]') ? 'at the popup' : 'in the page'}`);
		return `${open.length} open, focus ${has.getAttribute('role') ?? has.localName} "${name}", highlighted ${[...document.querySelectorAll('[data-highlighted]')].map((el) => words(el).slice(0, 20)).join() || 'none'}${guards.length ? `, guards ${guards.join(', ')}` : ''}`;
	});
let apart = 0;
for (const [what, route, trigger] of CASES)
	for (const keys of KEYS) {
		const seen = [];
		for (const [side, page] of pages.entries()) {
			await page.goto('about:blank');
			await page.goto(SIDES[side] + route);
			await page.waitForTimeout(1500);
			await trigger(page).click({ timeout: 5000 });
			await page.waitForTimeout(600);
			seen[side] = [`pressed: ${await look(page)}`];
			for (const key of keys) {
				await page.keyboard.press(key);
				await page.waitForTimeout(350);
				seen[side].push(`${key}: ${await look(page)}`);
			}
		}
		const [old, neu] = seen;
		const other = old.flatMap((line, i) => (line === neu[i] ? [] : [`\n      original ${line}\n      port     ${neu[i]}`]));
		if (other.length) apart++;
		console.log(`${other.length ? 'APART' : 'same '} ${what}: ${keys.join(' ')}${other.join('')}`);
	}
console.log(`${apart} apart`);
await browser.close();
process.exitCode = apart ? 1 : 0;
