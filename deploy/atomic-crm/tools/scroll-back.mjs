// How far each list is scrolled as it is come back to, on both sides: from a record by the list's link, with the
// browser's back, after a reload, and by the link from another list.
//   node deploy/atomic-crm/tools/scroll-back.mjs
import { launch } from './browser.mjs';

const browser = await launch();
const seen = {};
for (const [side, origin] of [['old', 'http://localhost:47350/#'], ['new', 'http://127.0.0.1:47360']]) {
	const page = await (await browser.newContext({ viewport: { width: 1280, height: 700 } })).newPage();
	page.setDefaultTimeout(8000);
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill('janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	const settle = async () => (await page.waitForLoadState('networkidle'), await page.waitForTimeout(900));
	const tab = (name) => page.locator('header').getByRole('link', { name, exact: true }).first().click();
	const note = async (name) => {
		await settle();
		(seen[name] ??= {})[side] = await page.evaluate(() => `${Math.round(scrollY)}, kept ${Object.keys(localStorage).filter((k) => /scrollPosition/.test(k)).map((k) => `${k.replace('RaStoreCRM.', '')}=${Math.round(localStorage.getItem(k))}`).sort()}`);
	};
	for (const [list, record] of [['Contacts', 'main a[href*="/contacts/"][href*="/show"]'], ['Companies', 'main a[href*="/companies/"][href*="/show"]'], ['Deals', '[data-rfd-draggable-id]']]) {
		await tab(list);
		await note(`${list}: opened`);
		await page.mouse.wheel(0, 333);
		await note(`${list}: scrolled`);
		await page.locator(record).nth(8).click();
		await note(`${list}: a record of it`);
		if (list === 'Deals') await page.keyboard.press('Escape');
		else await tab(list);
		await note(`${list}: back by its link`);
		await tab('Dashboard');
		await note(`${list}: dashboard`);
		await page.goBack();
		await note(`${list}: the browser's back`);
		await page.reload();
		await note(`${list}: reloaded`);
	}
	await tab('Contacts');
	await note('Contacts after Deals');
	await tab('Companies');
	await note('Companies after Contacts');
}
let bad = 0;
for (const [name, { old, new: neu }] of Object.entries(seen)) {
	if (old !== neu) bad++;
	console.log(old === neu ? `same ${name}: ${old}` : `DIFFERENT ${name}\n  - ${old}\n  + ${neu}`);
}
console.log(`${Object.keys(seen).length - bad} of ${Object.keys(seen).length} the same`);
await browser.close();
process.exit(bad ? 1 : 0);
