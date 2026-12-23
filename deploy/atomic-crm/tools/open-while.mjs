// A menu, a list or a dialog opened while the page is on its way stays open with what is typed in it, with 300 ms added to every
// request; and the page put off for it is drawn once it is closed.   node deploy/atomic-crm/tools/open-while.mjs [http://127.0.0.1:47360]
import { launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const browser = await launch();
let failed = 0;
const say = (ok, what, more = '') => (ok || failed++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || !more ? '' : `: ${more}`}`));
const OPEN = '[data-slot="dropdown-menu-content"], [data-slot="select-content"], [data-slot="popover-content"], [data-slot="dialog-content"]';
const warm = (page) => page.getByRole('button', { name: /^Warm/ }).first().click();
const again = (page) => page.locator('header button:has(.lucide-rotate-cw)').first().click();
const button = (name) => (page) => page.getByRole('button', { name }).first().click();
const CASES = [
	['a filter, then the sort menu', '/contacts', warm, button(/Sort by/)],
	['a filter, then rows per page', '/contacts', warm, (page) => page.locator('main [role=combobox]').last().click()],
	['a filter, then the user menu', '/contacts', warm, (page) => page.locator('header button').last().click()],
	['a filter, then Search', '/contacts', warm, button(/Search/)],
	['refresh, then a task menu', '/', again, button('task actions')],
	['refresh, then Create task', '/', again, button('Create task')],
	['refresh, then Add tag', '/contacts/17/show', again, button('Add tag')],
];
const start = async (route) => {
	const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
	await context.request.post(`${origin}/api/auth/login`, { data: { email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' } });
	const page = await context.newPage();
	page.on('pageerror', (e) => say(false, `${route}: an error in the page`, e.message.slice(0, 160)));
	await page.goto(origin + route);
	await page.waitForTimeout(1300);
	const cdp = await context.newCDPSession(page);
	await cdp.send('Network.enable');
	await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: -1, uploadThroughput: -1 });
	return page;
};
for (const [what, route, first, open] of CASES) {
	const page = await start(route);
	await first(page);
	await page.waitForTimeout(60);
	await open(page);
	const seen = [];
	for (const wait of [150, 400, 1200]) {
		await page.waitForTimeout(wait);
		seen.push(await page.locator(OPEN).filter({ visible: true }).count());
	}
	const focus = await page.evaluate((sel) => Boolean(document.activeElement.closest(sel)), OPEN);
	say(seen.join() === '1,1,1' && focus, what, `open ${seen.join()}, focus in it ${focus}`);
	await page.context().close();
}
{
	const page = await start('/deals');
	await button('Add filter')(page);
	await page.getByRole('menuitemcheckbox', { name: 'Company' }).click();
	await page.getByRole('combobox', { name: 'Company' }).click();
	await page.getByPlaceholder('Search...').fill('Kub');
	await page.waitForTimeout(2600);
	const found = (await page.getByRole('option').allInnerTexts()).join(', ');
	say(found.startsWith('Dibbert - Kub'), 'typed in the list of a filter just added', found.slice(0, 120));
	await page.context().close();
}
{
	const page = await start('/');
	await again(page);
	await page.waitForTimeout(60);
	await button('Create task')(page);
	await page.waitForTimeout(200);
	await page.getByRole('dialog').locator('textarea').first().fill('Written meanwhile');
	await page.waitForTimeout(1200);
	// A word of the page changed by hand: the server's page puts it right. (No request tells: the answer put off is still good.)
	const title = () => page.locator('main h2').first();
	const said = await title().innerText();
	await title().evaluate((el) => (el.textContent = 'By hand'));
	await page.waitForTimeout(500);
	const waiting = await title().innerText();
	say((await page.getByRole('dialog').locator('textarea').first().inputValue()) === 'Written meanwhile', 'a task begun keeps its text');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(1200);
	say(waiting === 'By hand' && (await title().innerText()) === said && (await page.locator(OPEN).filter({ visible: true }).count()) === 0, 'and once it is closed the page is drawn again', `${waiting}, then ${await title().innerText()}`);
	await page.context().close();
}
console.log(failed ? `${failed} failed` : 'all as it must be');
await browser.close();
process.exit(failed ? 1 : 0);
