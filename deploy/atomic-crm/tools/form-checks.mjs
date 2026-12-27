// What the forms of a contact, a company and one's own profile say of what is typed in them, both sides: which fields are wrong
// and with which words, before the form is sent, as it is sent and with every change after; what a form fills in by itself (the
// names from an address, the letters of the picture, a type taken back); the arrows of the pronouns; what would be written.
// Nothing is: every write is held back.
//   node deploy/atomic-crm/tools/form-checks.mjs [http://127.0.0.1:47360]
import { devices, launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const SIDES = [process.env.OLD ?? 'http://localhost:47350/#', origin];
const field = (name) => (page) => page.locator(`[name="${name}"]`).last();
const row = (list, part) => (page) => page.locator(`[name^="${list}."]${part ? `[name$=".${part}"]` : ''}`).last();
const fill = (what, text) => [`${what} "${text}"`, (page) => (typeof what === 'string' ? field(what) : what)(page).fill(text)];
const row0 = (list, part, text) => [`${list} "${text}"`, (page) => row(list, part)(page).fill(text)];
const press = (name, which = 'first') => [`press ${name}`, (page) => page.getByRole('button', { name, exact: true })[which]().click()];
const nth = (name, i) => [`press ${name} ${i}`, (page) => page.getByRole('button', { name, exact: true }).nth(i).click()];
const key = (keys) => [keys, (page) => page.keyboard.press(keys)];
const leave = ['leave the field', (page) => page.evaluate(() => document.activeElement.blur())];
const choose = (i, name) => [`choose ${name}`, async (page) => {
	await page.locator('[data-slot=select-trigger]').nth(i).click();
	await page.waitForTimeout(350);
	await page.getByRole('option', { name }).click();
}];
const CONTACT = '/contacts/create';
const CASES = [
	['a contact: names', CONTACT, [fill('first_name', 'Ada'), fill('last_name', 'byron')]],
	['a contact: an address of two names', CONTACT, [row0('email_jsonb', 'email', 'grace.hopper@navy.mil'), leave, row0('email_jsonb', 'email', 'a.b@c.de'), leave]],
	['a contact: an address of one name', CONTACT, [row0('email_jsonb', 'email', 'solo@x.org'), leave]],
	['a contact: sent empty', CONTACT, [press('Save'), fill('first_name', ' '), fill('last_name', 'B'), fill('last_name', '')]],
	['a contact: addresses', CONTACT, [fill('first_name', 'A'), fill('last_name', 'B'), row0('email_jsonb', 'email', 'nonsense'), fill('linkedin_url', 'foo'), press('Save'), fill('linkedin_url', 'https://x.org'), fill('linkedin_url', 'https://www.linkedin.com/in/a'), press('Add'), row0('email_jsonb', 'email', 'bad'), row0('email_jsonb', 'email', 'a@b.co'), row0('email_jsonb', 'email', '')]],
	['a contact: without a manager', CONTACT, [fill('first_name', 'A'), fill('last_name', 'B'), press('Clear value', 'last'), press('Save'), choose(2, 'Lori Feest'), press('Save')]],
	['a contact: saved', CONTACT, [fill('first_name', ' A '), fill('last_name', 'B'), row0('email_jsonb', 'email', 'a@b.co'), press('Save')]],
	['a contact: the first type cleared', CONTACT, [nth('Clear value', 0), nth('Clear value', 0), nth('Clear value', 0)]],
	['a contact: a type cleared after a name', CONTACT, [fill('first_name', 'A'), nth('Clear value', 1)]],
	['a contact: rows', CONTACT, [press('Add'), ['take the second out', (page) => page.locator('.button-remove').nth(1).click()], press('Add'), nth('Clear value', 1)]],
	['a contact: pronouns by the keys', CONTACT, [['into them', (page) => page.locator('[role=radio]').first().focus()], ...['ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'Enter', 'Tab', 'Shift+Tab', 'Space'].map(key)]],
	['a contact: pronouns and newsletter by their words', CONTACT, [['She/Her', (page) => page.getByText('She/Her').click()], ['Has newsletter', (page) => page.getByText('Has newsletter').click()], ['the word over a select', (page) => page.getByText('Account manager').click()]]],
	['a contact there is', '/contacts/17', [nth('Clear value', 0), fill('linkedin_url', 'zz'), press('Save'), fill('first_name', '')]],
	['a company', '/companies/create', [fill('website', 'nope'), press('Create Company'), fill('name', 'X'), fill('website', 'nope.org'), fill('name', ''), fill('name', ' '), press('Add'), row0('context_links', '', 'zz'), row0('context_links', '', 'zz.org'), row0('context_links', '', 'bad link'), fill('linkedin_url', 'https://a.org'), press('Create Company'), ['take the link out', (page) => page.locator('.button-remove').first().click()], fill('linkedin_url', '')]],
	['one’s own profile', '/profile', [press('Edit'), press('Add'), row0('secondary_emails', '', 'zz'), press('Save'), row0('secondary_emails', '', 'zz@a.org'), row0('secondary_emails', '', 'zz')]],
	['a phone: a new contact', '/contacts', [press('Create'), ['Contact', (page) => page.getByRole('menuitem', { name: 'Contact' }).click()], press('Save'), fill('first_name', 'Ada'), row0('email_jsonb', 'email', 'x'), fill('last_name', 'B'), press('Save'), nth('Clear value', 0)], true],
	['a phone: a contact there is', '/contacts/17/show', [press('Edit'), fill('last_name', ''), fill('linkedin_url', 'q'), press('Save'), fill('last_name', 'L')], true],
];

const browser = await launch();
const open = async (at, phone) => {
	const { defaultBrowserType, ...iphone } = devices['iPhone 14'];
	const page = await (await browser.newContext(phone ? iphone : { viewport: { width: 1280, height: 900 } })).newPage();
	page.on('dialog', (dialog) => dialog.accept());
	page.on('pageerror', (error) => /fetch/i.test(error.message) || page.wrote.push(`error: ${error.message}`));
	page.wrote = [];
	await page.goto(`${at}/login`);
	await page.locator('input[name=email]').fill('janedoe@atomic.dev');
	await page.locator('input[name=password]').fill('atomic-crm-demo');
	await page.waitForTimeout(400);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((url) => !/login/.test(url.href));
	await page.route(/\/rest(\/v1)?\/(contacts|companies|sales)\b|functions/, (route) => {
		const request = route.request();
		if (request.method() === 'GET') return route.continue();
		// Left out where there is nothing, on the original; written as such in the port.
		const body = Object.entries(JSON.parse(request.postData() ?? '{}')).filter(([name, value]) => value !== null && !/_seen$/.test(name));
		page.wrote.push(`${request.method()} ${JSON.stringify(Object.fromEntries(body.sort()))}`);
		return route.abort();
	});
	return page;
};
const look = (page, pressed) =>
	page.evaluate((pressed) => {
		const all = (selector) => [...document.querySelectorAll(selector)].filter((el) => el.checkVisibility() && !el.closest('header, [data-closed]'));
		const words = (el) => el.innerText.replace(/\s+/g, ' ').trim();
		const has = document.activeElement;
		return JSON.stringify({
			wrong: all('[aria-invalid=true]').map((el) => el.name.replace(/\.\d+/, '')),
			labels: all('label[data-error=true]').map(words),
			said: all('p.text-destructive, [data-slot=form-message]').map(words),
			picture: all('button[aria-label=Change] [data-slot=avatar]').map(words),
			names: ['first_name', 'last_name'].map((name) => document.querySelector(`input[name=${name}]`)?.value),
			// The profile's choice of a language is out of the port's scope.
			chosen: location.href.endsWith('/profile') ? [] : all('form [data-slot=select-trigger]').map(words),
			pronoun: all('[role=radio]').map((el) => `${el.getAttribute('aria-checked')} ${el.tabIndex}`),
			newsletter: all('[role=switch]').map((el) => el.getAttribute('aria-checked')),
			focus: has.name?.replace(/\.\d+/, '') || `${has.getAttribute('role') ?? has.localName} ${has.getAttribute('aria-checked') ? document.getElementById(has.getAttribute('aria-labelledby'))?.innerText : ''}`,
			open: all('[role=listbox]').length,
			// They go by themselves.
			messages: pressed && all('[data-sonner-toast]').length > 0,
		});
	}, pressed);
let apart = 0;
const pages = {};
for (const [what, route, steps, phone = false] of CASES) {
	pages[phone] ??= [await open(SIDES[0], phone), await open(SIDES[1], phone)];
	const seen = [];
	for (const [side, page] of pages[phone].entries()) {
		const told = [];
		page.wrote = [];
		await page.goto('about:blank');
		await page.goto(SIDES[side] + route);
		await page.waitForTimeout(1500);
		for (const [name, act] of steps) {
			await act(page).catch((error) => told.push(`${name}: ${error.message.split('\n')[0]}`));
			await page.waitForTimeout(400);
			told.push(`${name}: ${await look(page, name.startsWith('press'))}`);
		}
		seen.push([...told, ...page.wrote]);
	}
	const at = seen[0].findIndex((line, i) => line !== seen[1][i]);
	const same = at < 0 && seen[0].length === seen[1].length;
	if (!same) apart++;
	console.log(`${same ? 'same ' : 'APART'} ${what}, ${steps.length} steps${same ? '' : `\n  original ${seen[0][at] ?? '(nothing)'}\n  port     ${(at < 0 ? seen[1][seen[0].length] : seen[1][at]) ?? '(nothing)'}`}`);
}
await browser.close();
console.log(`${CASES.length - apart} of ${CASES.length} forms the same`);
process.exit(apart ? 1 : 0);
