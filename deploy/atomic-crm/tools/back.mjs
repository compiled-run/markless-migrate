// Going back, with 300 ms added to every request: the page left is there at once, also one that was opened by its address, and
// one that was changed since is not shown as it was. It writes (the port only).   node deploy/atomic-crm/tools/back.mjs [origin]
import { launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const browser = await launch();
let failed = 0;
const say = (ok, what, more = '') => (ok || failed++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? `: ${more}` : ''}`));
for (const phone of [true, false]) {
	const context = await browser.newContext(phone ? { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
	await context.request.post(`${origin}/api/auth/login`, { data: { email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' } });
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
	const cdp = await context.newCDPSession(page);
	await cdp.send('Network.enable');
	await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: -1, uploadThroughput: -1 });
	const at = phone ? 'phone' : 'desktop';
	const shows = async (what, go, test, most) => {
		await page.evaluate((source) => {
			const holds = new Function(`return (${source})()`);
			const t0 = performance.now();
			window.__shown = undefined;
			const frame = () => (holds() ? (window.__shown = Math.round(performance.now() - t0)) : requestAnimationFrame(frame));
			addEventListener('popstate', () => requestAnimationFrame(frame), { once: true, capture: true });
		}, test.toString());
		await go();
		await page.waitForFunction(() => window.__shown !== undefined, null, { timeout: 5000 }).catch(() => {});
		const ms = await page.evaluate(() => window.__shown);
		say(ms !== undefined && ms < most, `${at}: ${what}`, ms === undefined ? 'never' : `${ms} ms`);
		await page.waitForTimeout(1500);
	};
	const contact = () => location.pathname === '/contacts/319/show' && /\b1 task\b|Add task/i.test(document.querySelector('main').innerText);
	const list = () => location.pathname === '/contacts' && document.querySelectorAll('main a[href*="/show"]').length > 10;
	await page.goto(`${origin}/contacts/319/show`);
	await page.waitForTimeout(3500);
	if (phone) await page.getByRole('button', { name: 'Back to list' }).tap();
	else await page.locator('header').getByRole('link', { name: 'Contacts', exact: true }).click();
	await page.waitForTimeout(2500);
	await shows('contact by its address, the list, Back', () => page.goBack(), contact, 120);
	await shows('and Forward', () => page.goForward(), list, 120);
	await shows('and Back', () => page.goBack(), contact, 120);
	// Changed, left and come back to: as it is now.
	if (phone) await page.getByRole('tab', { name: /task/ }).tap();
	const box = page.locator('[data-task-rows] [role=checkbox]:visible').first();
	const was = await box.getAttribute('aria-checked');
	await (phone ? box.tap() : box.click());
	await page.waitForTimeout(900);
	if (phone) await page.getByRole('button', { name: 'Back to list' }).tap();
	else await page.locator('header').getByRole('link', { name: 'Contacts', exact: true }).click();
	await page.waitForTimeout(2500);
	await page.goBack();
	await page.waitForTimeout(1200);
	const now = await page.locator('[data-task-rows] [role=checkbox]').first().getAttribute('aria-checked');
	say(now !== was, `${at}: a task ticked before leaving is ticked when coming back`, `${was}, then ${now}`);
	say(!errors.length, `${at}: no error in the page`, errors.join(' | '));
	await context.close();
}
console.log(failed ? `${failed} failed` : 'all as it must be');
await browser.close();
process.exit(failed ? 1 : 0);
