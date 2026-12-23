// The tab key in every dialog and drawer, both sides: where it goes, round and back.
//   node deploy/atomic-crm/tools/dialog-keys.mjs [http://127.0.0.1:47360]
import { devices, launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const SIDES = [process.env.OLD ?? 'http://localhost:47350/#', origin];
const button = (name) => (page, phone) => page.getByRole('button', { name }).first()[phone ? 'tap' : 'click']();
const create = (what) => async (page) => {
	await page.getByRole('button', { name: 'Create', exact: true }).tap();
	await page.getByRole('menuitem', { name: what }).tap();
};
const CASES = [
	['Create task', '/', button('Create task')],
	['Add task', '/contacts/17/show', button('Add task')],
	['Search', '/', button('Search')],
	['New Deal', '/deals', (page) => page.getByRole('link', { name: 'New Deal' }).click()],
	['a deal', '/deals', (page) => page.locator('[data-rfd-draggable-id="30"]').click()],
	['Change picture', '/profile', button('Change')],
	['Merge', '/contacts/17', button(/Merge/)],
	['Edit tag', '/settings', button(/Edit/)],
	['phone: Search', '/', button('Search'), true],
	['phone: Create Contact', '/', create('Contact'), true],
	['phone: Create Note', '/', create('Note'), true],
	['phone: Create Task', '/', create('Task'), true],
	['phone: Edit contact', '/contacts/17/show', button('Edit'), true],
];
const browser = await launch();
const contexts = {};
const contextOf = async (at, phone) => {
	const key = `${at}${phone}`;
	if (contexts[key]) return contexts[key];
	const context = await browser.newContext(phone ? { ...devices['iPhone 13'], defaultBrowserType: undefined } : { viewport: { width: 1280, height: 900 } });
	const page = await context.newPage();
	await page.goto(`${at}/login`);
	await page.locator('input[name=email]').fill('janedoe@atomic.dev');
	await page.locator('input[name=password]').fill('atomic-crm-demo');
	await page.waitForTimeout(400);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	return (contexts[key] = page);
};
const look = (page) =>
	page.evaluate(() => {
		const has = document.activeElement;
		if (has === document.body) return 'nothing';
		// A field by its kind: the original leaves some without a name.
		const words = has.matches('input, textarea') ? (has.getAttribute('placeholder') ?? has.type) : (has.getAttribute('aria-label') ?? has.textContent ?? '');
		return `${has.getAttribute('role') ?? has.localName} "${words.replace(/\s+/g, ' ').trim().slice(0, 22)}"${has.closest('[role=dialog]') ? '' : ' OUTSIDE'}`;
	});
let apart = 0;
for (const [what, route, open, phone = false] of CASES) {
	const ends = [];
	for (const at of SIDES) {
		const page = await contextOf(at, phone);
		await page.goto('about:blank');
		await page.goto(at + route);
		await page.waitForTimeout(2000);
		await open(page, phone);
		await page.waitForTimeout(1300);
		const seen = [await look(page)];
		// Attachments are left out of the port: their controls are passed over.
		const press = async (key) => {
			await page.keyboard.press(key);
			await page.waitForTimeout(60);
			if (/Drop some files|Attach document/.test(await look(page))) await page.keyboard.press(key);
			seen.push(await look(page));
		};
		for (let i = 0; i < 26; i++) await press('Tab');
		for (let i = 0; i < 4; i++) await press('Shift+Tab');
		ends.push(seen);
	}
	const [old, neu] = ends;
	const at = old.findIndex((line, i) => line !== neu[i]);
	if (at >= 0) apart++;
	console.log(at < 0 ? `same  ${what}` : `APART ${what}, step ${at}\n      original ${old.slice(Math.max(0, at - 1), at + 3).join(' > ')}\n      port     ${neu.slice(Math.max(0, at - 1), at + 3).join(' > ')}`);
}
console.log(`${apart} apart`);
await browser.close();
process.exitCode = apart ? 1 : 0;
