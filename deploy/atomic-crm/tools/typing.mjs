// What is typed or half written stays when a page comes: a word typed in each list's search while its results are on the way,
// a note begun while the page is drawn again. And a range of contacts ticked with Shift.
//   node deploy/atomic-crm/tools/typing.mjs [http://127.0.0.1:47360]
import { launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const browser = await launch();
let failed = 0;
const say = (ok, what, more = '') => (ok || failed++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? `: ${more}` : ''}`));
const open = async (route, latency) => {
	const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
	await context.request.post(`${origin}/api/auth/login`, { data: { email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' } });
	const page = await context.newPage();
	page.on('pageerror', (e) => say(false, `${route}: an error in the page`, e.message.slice(0, 160)));
	await page.goto(origin + route);
	await page.waitForTimeout(1000);
	const cdp = await context.newCDPSession(page);
	await cdp.send('Network.enable');
	await cdp.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: -1, uploadThroughput: -1 });
	return page;
};
for (const route of ['/contacts', '/companies', '/deals'])
	for (const latency of [0, 100, 300]) {
		const lost = [];
		for (const pause of [450, 520, 600, 750]) {
			const page = await open(route, latency);
			const field = () => page.getByPlaceholder(/^Search/).first();
			await field().click();
			await page.keyboard.type('an', { delay: 60 });
			await page.waitForTimeout(pause);
			await page.keyboard.type('nabel', { delay: 45 });
			await page.waitForTimeout(1500 + latency * 3);
			const got = await field().inputValue();
			const asked = JSON.parse(new URL(page.url()).searchParams.get('filter') ?? '{}').q;
			if (got !== 'annabel' || asked !== 'annabel') lost.push(`"${got}", searched for "${asked}"`);
			await page.context().close();
		}
		say(!lost.length, `${route}: a word typed while results come, ${latency} ms added`, lost.join('; '));
	}
for (const route of ['/contacts', '/companies', '/deals', '/sales']) {
	// The caret stays where it is: written on after the results have come, and in the middle of the word while they come.
	const page = await open(route, 300);
	const field = () => page.getByPlaceholder(/^Search/).first();
	await field().click();
	await page.keyboard.type('an', { delay: 60 });
	await page.waitForTimeout(1600);
	await page.keyboard.type('na', { delay: 60 });
	await page.waitForTimeout(1600);
	const on = await field().inputValue();
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.type('X');
	await page.waitForTimeout(650);
	await page.keyboard.type('Y', { delay: 60 });
	await page.waitForTimeout(1700);
	const inside = await field().inputValue();
	say(on === 'anna' && inside === 'anXYna', `${route}: the caret stays`, `${on}, ${inside}`);
	await page.context().close();
}
{
	const page = await open('/contacts/319/show', 300);
	await page.locator('main textarea').first().fill('Half a no');
	await page.getByRole('button', { name: 'task actions' }).first().click();
	await page.waitForTimeout(300);
	await page.getByRole('menuitem', { name: 'Postpone to tomorrow' }).click();
	await page.waitForTimeout(250);
	await page.locator('main textarea').first().click();
	await page.keyboard.press('End');
	await page.keyboard.type('te, written on', { delay: 60 });
	await page.waitForTimeout(1500);
	const text = await page.locator('main textarea').first().inputValue();
	say(text === 'Half a note, written on', 'a note begun, while the page is drawn again', text);
	await page.getByRole('button', { name: 'Add this note' }).click();
	await page.waitForTimeout(3000);
	say((await page.locator('main textarea').first().inputValue()) === '' && (await page.getByText('Half a note, written on').count()) === 1, 'and once it is added the field is empty', await page.locator('main textarea').first().inputValue());
	await page.context().close();
}
{
	const page = await open('/contacts', 0);
	const box = (n) => page.locator('main [role=checkbox]').nth(n);
	const ticked = () => page.locator('main [role=checkbox]').evaluateAll((all) => all.map((b, i) => (b.getAttribute('aria-checked') === 'true' ? i : '')).filter((x) => x !== '').join(' '));
	await box(0).click();
	await box(3).click({ modifiers: ['Shift'] });
	await page.waitForTimeout(200);
	say((await ticked()) === '0 1 2 3' && (await page.getByText('4 items selected').count()) === 1, 'contacts: the first ticked, then the fourth with Shift', await ticked());
	await box(1).click({ modifiers: ['Shift'] });
	await page.waitForTimeout(200);
	say((await ticked()) === '0' && (await page.getByText('1 item selected').count()) === 1, 'and the second with Shift: those between are unticked', await ticked());
	await page.context().close();
}
console.log(failed ? `${failed} failed` : 'all as it must be');
await browser.close();
process.exit(failed ? 1 : 0);
