// A list's own link in the header, pressed on the list after it was filtered, sorted, turned over or given other rows a page:
// the list stays as it is, as in the original, where the link goes to what the list was left with. Both sides, then compared.
//   node deploy/atomic-crm/tools/list-links.mjs [http://127.0.0.1:47360]
import { launch } from './browser.mjs';
const SIDES = [['original', `${process.env.OLD ?? 'http://localhost:47351'}/#`], ['port', process.argv[2] ?? 'http://127.0.0.1:47360']];
const LISTS = { Companies: { path: '/companies', filter: 'Health Care' }, Contacts: { path: '/contacts', filter: 'Cold' } };
const b = await launch();
const seen = {};
for (const [side, at] of SIDES) {
	const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
	p.setDefaultTimeout(10_000);
	await p.goto(`${at}/login`);
	await p.getByLabel('Email').fill('janedoe@atomic.dev');
	await p.getByLabel('Password').fill('atomic-crm-demo');
	await p.getByRole('button', { name: 'Sign in' }).click();
	await p.waitForURL((u) => !/login/.test(u.href));
	// Contacts of one last name come in the database's order, which is its own on each side (LOG, accepted differences).
	const now = async (what) => {
		await p.waitForTimeout(1300);
		return p.evaluate((ties) => `${(location.hash || `#${location.pathname}${location.search}`).slice(1)} | ${document.querySelectorAll('main a[href*="/show"]').length} rows, first ${ties ? '(tied)' : document.querySelector('main a[href*="/show"]')?.textContent?.trim().slice(0, 30)}, ${document.querySelector('main [role=combobox]')?.textContent} a page`, what === 'Contacts sort');
	};
	for (const [name, { path, filter }] of Object.entries(LISTS)) {
		const press = {
			filter: () => p.getByRole('button', { name: filter }).first().click(),
			sort: async () => (await p.getByRole('button', { name: /Sort by/ }).click(), await p.getByRole('menuitem').nth(1).click()),
			'rows a page': async () => (await p.locator('main [role=combobox]').first().click(), await p.getByRole('option', { name: '10', exact: true }).click()),
			'next page': () => p.getByLabel('Go to next page').first().click(),
		};
		const link = () => p.locator('header').getByRole('link', { name, exact: true }).first().click();
		for (const [what, run] of Object.entries(press))
			for (const soon of [false, true]) {
				await p.evaluate(() => Object.keys(localStorage).filter((k) => k.endsWith('.listParams')).forEach((k) => localStorage.removeItem(k)));
				await p.goto('about:blank');
				await p.goto(`${at}${path}`);
				await p.locator('main [role=combobox]').first().waitFor();
				await p.waitForTimeout(900);
				const say = async (step) => (seen[`${name}: ${what}${soon ? ', the link at once' : ''}: ${step}`] ??= {})[side] = await now(`${name} ${what}`);
				await run();
				if (!soon) await say('done');
				await link();
				await say('the link');
				await link();
				await say('the link again');
				await p.goBack();
				await say('back');
			}
	}
}
await b.close();
let apart = 0;
for (const [what, { original, port }] of Object.entries(seen)) {
	if (original === port) console.log(`same ${what}: ${port}`);
	else console.log(`APART ${what}\n   original ${original}\n   port     ${port}`), apart++;
}
console.log(`${apart} apart`);
process.exitCode = apart ? 1 : 0;
