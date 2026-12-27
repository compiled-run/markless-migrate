// The tab key in every dialog and drawer, both sides: where it goes, round and back; and where a press on the magnifier before a
// search field leaves the focus; and whether the page is in reach again while what Escape closed still fades.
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
const picker = (nth) => (page) => page.locator('main [role=combobox], main button[aria-haspopup=dialog]').nth(nth).click();
const MAGNIFIERS = [
	['Search', '/', button('Search')],
	["a contact's company", '/contacts/create', picker(0)],
	['the currency', '/settings', picker(0)],
	["the board's account manager", '/deals', picker(0)],
	['phone: Search', '/', button('Search'), true],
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
for (const [what, route, open, phone = false] of MAGNIFIERS) {
	const ends = [];
	for (const at of SIDES) {
		const page = await contextOf(at, phone);
		await page.goto('about:blank');
		await page.goto(at + route);
		await page.waitForTimeout(2000);
		await open(page, phone);
		await page.waitForTimeout(800);
		await page.locator('[data-slot="input-group-addon"]:visible').first()[phone ? 'tap' : 'click']();
		await page.waitForTimeout(200);
		ends.push(await page.evaluate(() => document.activeElement?.matches('input[cmdk-input]') ? 'the field' : document.activeElement?.outerHTML.slice(0, 80)));
	}
	if (ends[0] !== ends[1]) apart++;
	console.log(`${ends[0] === ends[1] ? 'same ' : 'APART'} the magnifier, ${what}: ${ends[0] === ends[1] ? ends[0] : ends.join(' | ')}`);
}
const FADING = [
	['a deal', '/deals', (page) => page.locator('[data-rfd-draggable-id="30"]').click()],
	['Change picture', '/profile', button('Change')],
	['Merge', '/contacts/17', button(/Merge/)],
	['Search', '/', button('Search')],
	['a list', '/contacts', (page) => page.locator('main [role=combobox]').last().click()],
	['a menu', '/contacts', button(/Sort by/)],
];
for (const [what, route, open] of FADING) {
	const ends = [];
	for (const at of SIDES) {
		const page = await contextOf(at, false);
		await page.goto('about:blank');
		await page.goto(at + route);
		await page.waitForTimeout(2000);
		await open(page);
		await page.waitForTimeout(800);
		await page.evaluate(() => {
			globalThis.last = 'gone at once';
			const until = performance.now() + 1500;
			const look = () => {
				const main = document.querySelector('main');
				if (document.querySelector('[data-closed]')?.getClientRects().length) globalThis.last = `${main.closest('[aria-hidden=true], [inert]') ? 'page hidden' : 'page there'}, ${getComputedStyle(document.body).overflow === 'hidden' ? 'locked' : 'scrolls'}`;
				if (performance.now() < until) requestAnimationFrame(look);
			};
			look();
		});
		await page.keyboard.press('Escape');
		await page.waitForTimeout(1000);
		ends.push(await page.evaluate(() => globalThis.last));
	}
	if (ends[0] !== ends[1]) apart++;
	console.log(`${ends[0] === ends[1] ? 'same ' : 'APART'} behind what fades, ${what}: ${ends[0] === ends[1] ? ends[0] : ends.join(' | ')}`);
}
console.log(`${apart} apart`);
await browser.close();
process.exitCode = apart ? 1 : 0;
