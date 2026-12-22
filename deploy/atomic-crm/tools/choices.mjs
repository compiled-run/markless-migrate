// SLOW=400 delays every script by that many ms.
// Chooses something in every menu, select and picker whose choices are a list's rows, and reads what came of it: the
// address, or what was saved. It writes: use a fresh copy of the seed.  node deploy/atomic-crm/tools/choices.mjs [origin]
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const browser = await chromium.launch();
const errors = new Set();
async function open(options = {}) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
	await context.route(/marmelab\.com|gravatar\.com|favicon\.show/, (r) => r.abort()); if (process.env.SLOW) await context.route('**/build/**', async (r) => (await new Promise((done) => setTimeout(done, Number(process.env.SLOW))), r.continue()));
	const page = await context.newPage();
	page.setDefaultTimeout(5000);
	page.on('pageerror', (e) => errors.add(`${page.url().replace(origin, '')} ${e.message.slice(0, 200)}`));
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill('janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	return page;
}
const page = await open();
const phone = await open({ viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true });
const go = async (p, route) => {
	await p.goto(origin + route);
	await p.waitForLoadState('networkidle');
};
const api = (query) => page.evaluate(async (q) => (await (await fetch(`/api/rest/${q}`)).json())[0], query);
const at = (p) => decodeURIComponent(p.url().replace(origin, ''));
const settle = (p) => p.waitForTimeout(1200);
let failed = 0;
async function check(name, wanted, run) {
	try {
		const got = await run();
		const ok = wanted.test(String(got));
		if (!ok) failed++;
		console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${got}`);
	} catch (error) {
		failed++;
		console.log(`FAIL ${name}: ${error.message.split('\n').slice(0, 4).join(' ').slice(0, 330)}`);
	}
}
const choose = async (p, scope, label, option) => {
	await scope.getByRole('combobox', { name: label }).click();
	await p.getByRole('option', { name: option, exact: true }).click();
	await p.waitForTimeout(250);
};

await check('contacts: sort', /sort=first_name/, async () => (await go(page, '/contacts'), await page.getByRole('button', { name: /Sort by/ }).click(), await page.getByRole('menuitem', { name: /First name/ }).click(), await settle(page), at(page)));
await check('contacts: rows a page', /perPage=50/, async () => (await go(page, '/contacts'), await page.locator('#contacts-per-page').click(), await page.getByRole('option', { name: '50' }).click(), await settle(page), at(page)));
await check('companies: sort', /sort=nb_contacts/, async () => (await go(page, '/companies'), await page.getByRole('button', { name: /Sort by/ }).click(), await page.getByRole('menuitem', { name: /contacts/i }).click(), await settle(page), at(page)));
await check('companies: rows a page', /perPage=50/, async () => (await go(page, '/companies'), await page.locator('#per-page').click(), await page.getByRole('option', { name: '50' }).click(), await settle(page), at(page)));
await check("a company's contacts: sort", /changed true/, async () => {
	await go(page, '/companies/52/show');
	const names = () => page.locator('main a[href*="/contacts/"]').allInnerTexts();
	await page.getByRole('tab', { name: /contact/i }).click();
	await page.waitForTimeout(500);
	const label = await page.locator('#company-contacts-sort').innerText();
	const before = (await names()).join();
	await page.locator('#company-contacts-sort').click();
	const items = page.getByRole('menuitem');
	await items.nth(1).click();
	await settle(page);
	return `"${label.trim()}" to "${(await page.locator('#company-contacts-sort').innerText()).trim()}", changed ${label !== (await page.locator('#company-contacts-sort').innerText()) || before !== (await names()).join()}`;
});
await check('deals: account manager', /sales_id/, async () => (await go(page, '/deals'), await page.locator('#deals-manager').click(), await page.getByRole('option').nth(1).click(), await settle(page), at(page)));
await check('deals: filter by company', /company_id/, async () => (await go(page, '/deals'), await page.locator('#deals-add-filter').click(), await page.locator('.new-filter-item', { hasText: 'Company' }).click(), await settle(page), await page.locator('#deals-filter-company').click(), await page.waitForTimeout(700), await page.getByRole('option').first().click(), await settle(page), at(page)));
await check('contact: add a tag', /tags \d+ to \d+, one more true/, async () => {
	const before = (await api('contacts?id=eq.17')).tags.length;
	await go(page, '/contacts/17/show');
	await page.locator('#add-tag-trigger').click();
	await page.getByRole('menuitem').first().click();
	await settle(page);
	const after = (await api('contacts?id=eq.17')).tags.length;
	return `tags ${before} to ${after}, one more ${after === before + 1}`;
});
await check('contact: status', /cold/, async () => (await go(page, '/contacts/17/show'), await page.locator('#aside-status-trigger').click(), await page.getByRole('option', { name: 'Cold' }).click(), await settle(page), (await api('contacts?id=eq.17')).status));
for (const [where, route, button] of [['the dashboard', '/', 'Create task'], ['a contact', '/contacts/17/show', 'Add Task']])
	await check(`task type from ${where}`, /^call$/, async () => {
		await go(page, route);
		await page.getByRole('button', { name: button }).click();
		const dialog = page.getByRole('dialog', { name: /Create task/ });
		await dialog.getByLabel('Description').fill(`Type from ${where}`);
		if (route === '/') {
			await dialog.getByRole('combobox', { name: /contact/i }).click();
			await page.getByPlaceholder('Search...').fill('Nettie Bins');
			await page.getByRole('option', { name: /Nettie Bins/ }).click();
		}
		await choose(page, dialog, /Type/, 'Call');
		await dialog.getByRole('button', { name: 'Save' }).click();
		await settle(page);
		return (await api('tasks?order=id.desc&limit=1')).type;
	});
await check('task type in the task editor', /lunch/, async () => {
	await go(page, '/');
	await page.getByRole('button', { name: 'task actions' }).first().click();
	await page.getByRole('menuitem', { name: 'Edit' }).click();
	const dialog = page.getByRole('dialog', { name: 'Edit task' });
	await dialog.getByLabel('Description').fill('Edited type');
	await choose(page, dialog, /Type/, 'Lunch');
	await dialog.getByRole('button', { name: 'Save' }).click();
	await settle(page);
	return (await api('tasks?text=eq.Edited%20type')).type;
});
await check("a note's status", /hot|warm|cold|in-contract/, async () => {
	await go(page, '/contacts/17/show');
	const note = page.locator('[data-note]').first();
	const id = await note.getAttribute('data-note');
	await note.hover();
	await note.getByRole('button', { name: 'Edit note' }).click();
	await note.getByRole('button', { name: 'Show options' }).click();
	await page.waitForTimeout(400);
	await choose(page, note, /Status/, 'Hot');
	await note.getByRole('button', { name: 'Update note' }).click();
	await settle(page);
	return (await api(`contact_notes?id=eq.${id}`)).status;
});
await check('contact form: email type, manager', /Home, 3/, async () => {
	await go(page, '/contacts/17');
	await page.locator('#email_jsonb-0-trigger').click();
	await page.getByRole('option', { name: 'Home' }).click();
	await page.getByRole('combobox', { name: /Account manager/ }).click();
	const third = await api('sales?id=eq.3');
	await page.getByRole('option', { name: `${third.first_name} ${third.last_name}` }).click();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await page.waitForURL(/show/);
	const contact = await api('contacts?id=eq.17');
	return `${contact.email_jsonb[0].type}, ${contact.sales_id}`;
});
await check('phone: a new contact, its email type', /Other/, async () => {
	await go(phone, '/contacts');
	await phone.getByRole('button', { name: 'Create' }).click();
	await phone.getByRole('menuitem', { name: 'Contact' }).click();
	const drawer = phone.getByRole('dialog', { name: 'New Contact' });
	await drawer.getByLabel('First name').fill('Row');
	await drawer.getByLabel('Last name').fill('Choice');
	await drawer.getByPlaceholder('Email').first().fill('row@x.dev');
	await drawer.locator('#email_jsonb-0-trigger').click();
	await phone.getByRole('option', { name: 'Other' }).click();
	await drawer.getByRole('button', { name: 'Save' }).click();
	await phone.waitForURL(/show/);
	return (await api('contacts?first_name=eq.Row')).email_jsonb[0].type;
});
for (const [name, start, wanted] of [['a new task', async () => (await go(phone, '/contacts/17/show'), await phone.getByRole('button', { name: 'Create' }).click(), await phone.getByRole('menuitem', { name: 'Task' }).click()), /^demo$/]])
	await check(`phone: ${name}, its type`, wanted, async () => {
		await start();
		const drawer = phone.getByRole('dialog');
		await drawer.getByLabel('Description').fill('Phone type');
		await choose(phone, drawer, /Type/, 'Demo');
		await drawer.getByRole('button', { name: 'Save' }).click();
		await settle(phone);
		return (await api('tasks?text=eq.Phone%20type')).type;
	});
await check('bulk: create a tag with a colour', /#/, async () => {
	await go(page, '/contacts');
	await page.locator('main').getByRole('checkbox').first().click();
	await page.getByRole('button', { name: 'Tag', exact: true }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('button', { name: 'Create new tag' }).click();
	await dialog.getByPlaceholder('Enter tag name').fill('chosen');
	await dialog.locator('button.rounded-full').nth(3).click();
	await dialog.getByRole('button', { name: 'Save' }).click();
	await settle(page);
	return (await api('tags?name=eq.chosen')).color;
});
console.log(`${failed} failed; page errors: ${[...errors].join(' | ') || 'none'}`);
await browser.close();
process.exit(failed || errors.size ? 1 : 0);
