// What answers a press, with 300 ms added to every request: at once, whole, and without what was there going away in between.
// It writes (the port only).   node deploy/atomic-crm/tools/answers.mjs [http://127.0.0.1:47360]
import { deflateSync, crc32 } from 'node:zlib';
import { devices, launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const browser = await launch();
let failed = 0;
const say = (ok, what, more = '') => (ok || failed++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? `: ${more}` : ''}`));
const open = async (route, { phone = false, signedIn = true, rest = 3500 } = {}) => {
	const context = await browser.newContext(phone ? { ...devices['iPhone 13'], defaultBrowserType: undefined } : { viewport: { width: 1280, height: 1000 } });
	if (signedIn) await context.request.post(`${origin}/api/auth/login`, { data: { email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' } });
	const page = await context.newPage();
	page.on('pageerror', (e) => say(false, `${route}: an error in the page`, e.message.slice(0, 160)));
	const cdp = await context.newCDPSession(page);
	await cdp.send('Network.enable');
	await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: -1, uploadThroughput: -1 });
	await page.goto(origin + route);
	await page.waitForTimeout(rest);
	return page;
};
/** Every other look of the page from the press on, `look` run in the page each frame, with its time. */
const looks = async (page, look, press, ms = 2000) => {
	await page.evaluate((source) => {
		const see = new Function(`return (${source})()`);
		const seen = (window.__seen = []);
		let from;
		addEventListener('pointerdown', () => (from = performance.now()), { capture: true, once: true });
		const frame = () => {
			const now = see();
			if (window.__seen !== seen) return;
			if (now !== seen.at(-1)?.[1]) seen.push([from === undefined ? 0 : Math.round(performance.now() - from), now]);
			requestAnimationFrame(frame);
		};
		frame();
	}, look.toString());
	await press();
	await page.waitForTimeout(ms);
	return page.evaluate(() => window.__seen);
};
const told = (seen) => seen.map(([at, what]) => `${at} ${what}`).join(' | ').slice(0, 300);
const png = () => {
	const chunk = (type, data) => {
		const body = Buffer.concat([Buffer.from(type), data]);
		const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
		size.writeUInt32BE(data.length);
		sum.writeUInt32BE(crc32(body));
		return Buffer.concat([size, body, sum]);
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(200, 0);
	head.writeUInt32BE(200, 4);
	head[8] = 8;
	head[9] = 2;
	const row = Buffer.alloc(601, 90);
	row[0] = 0;
	return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(200).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
};

for (const [route, name] of [['/login', 'Sign in'], ['/forgot-password', 'Reset Password']]) {
	const page = await open(route, { signedIn: false, rest: 2000 });
	const toasts = () => page.locator('[data-sonner-toast]').count();
	await page.getByRole('button', { name }).click();
	await page.waitForTimeout(500);
	const once = await toasts();
	await page.getByRole('button', { name }).click();
	await page.waitForTimeout(500);
	say(once === 1 && (await toasts()) === 2, `${route}: sent empty, it says so, and again`, `${once}, then ${await toasts()}`);
	await page.context().close();
}
{
	const page = await open('/');
	const more = page.getByText('Load more activity');
	await more.scrollIntoViewIfNeeded();
	const seen = await looks(page, () => [...document.querySelectorAll('a[href="#"].w-full')].map((a) => (a.querySelector('.animate-spin') ? 'spinner' : a.textContent)).join(), () => more.click());
	say(seen[1]?.[1] === 'spinner' && seen[1][0] < 150 && seen[2]?.[0] < 900 && seen.length === 3, 'Load more activity', told(seen));
	await page.context().close();
}
{
	const page = await open('/profile');
	await page.getByRole('button', { name: 'Change', exact: true }).first().click();
	await page.locator('[data-slot=dialog-content] input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png() });
	await page.waitForTimeout(900);
	const pictures = () => ['header', '#profile-avatar'].map((at) => [...document.querySelectorAll(`${at} [data-slot="avatar"]`)].some((a) => a.checkVisibility() && [...a.querySelectorAll('img')].some((i) => i.checkVisibility() && i.complete && i.naturalWidth))).join();
	await page.getByRole('button', { name: 'Update Image' }).click();
	await page.waitForTimeout(3000);
	const button = page.getByRole('button', { name: 'Change', exact: true }).first();
	const opens = await looks(page, () => String(Boolean(document.querySelector('[data-slot="dialog-content"][data-open]')) + Boolean(document.querySelector('.cropper-crop-box'))), () => button.click(), 1200);
	say(opens.at(-1)[1] === '2' && opens.at(-1)[0] < 200, 'Change picture: the dialog comes with the picture in it', told(opens));
	const seen = await looks(page, pictures, () => page.getByRole('button', { name: 'Update Image' }).click(), 2600);
	say(seen.every(([, at]) => at === seen[0][1]) && /true/.test(seen[0][1]), 'and while a new one is saved no picture goes away', told(seen));
	await page.context().close();
}
{
	const page = await open('/settings');
	await page.locator('main input').first().fill('Another name');
	const seen = await looks(page, () => `${document.querySelector('header h1')?.textContent} ${document.querySelectorAll('[data-sonner-toast]').length > 0}`, () => page.getByRole('button', { name: 'Save' }).last().click());
	// (The original's message comes a frame after the name, too.)
	say(seen.length <= 3 && seen[1]?.[1].startsWith('Another name') && seen.at(-1)[1] === 'Another name true' && seen.at(-1)[0] < 700 && seen.at(-1)[0] - seen[1][0] < 50, 'settings saved: the name, and the message with it', told(seen));
	await page.context().close();
}
{
	const page = await open('/contacts/create');
	const seen = await looks(page, () => document.querySelector('[data-slot="popover-content"] [data-slot="command-list"]')?.textContent.slice(0, 30) ?? '-', () => page.getByRole('combobox', { name: /Company/ }).or(page.locator('#contact-create-company-trigger, [id$="company-trigger"]')).first().click(), 1200);
	say(seen.length <= 3 && !seen.some(([, text]) => /No matching/.test(text)) && seen.at(-1)[0] < 250 && seen.at(-1)[1].length > 5, 'a company field offers its companies at once', told(seen));
	await page.context().close();
}
{
	const page = await open('/contacts/319/show', { rest: 2000 });
	const add = page.getByRole('button', { name: 'Add this note' });
	await add.click();
	await page.waitForTimeout(900);
	const seen = await looks(page, () => String(document.querySelector('main textarea').offsetHeight), () => add.click(), 700);
	say(seen.length === 1, 'an empty note sent again: nothing jumps', told(seen));
	await page.context().close();
}
{
	const page = await open('/companies');
	const link = page.locator('main a[href*="/companies/"][href$="/show"]').nth(2);
	const seen = await looks(page, () => String([...document.querySelectorAll('main')].some((m) => m.checkVisibility() && m.querySelector('[role="tab"]'))), () => link.click(), 1500);
	say(seen.length === 2 && seen[1][0] < 120, 'a company opens at once', told(seen));
	await page.context().close();
}
{
	const page = await open('/', { phone: true, rest: 5000 });
	const text = () => document.querySelector('#root').innerText.slice(0, 80);
	const go = async (what, selector, most, i = 0) => {
		const seen = await looks(page, text, () => page.locator(selector).filter({ visible: true }).nth(i).tap(), 4000);
		say(seen.length > 1 && seen[1][0] < most, `phone: ${what}`, `${seen[1]?.[0]} ms`);
	};
	await go('Contacts, the first page changed to', 'nav a[href="/contacts"]', 150);
	await go('a contact', 'main a[href*="/show"]', 150, 2);
	await go('Tasks', 'nav a[href="/tasks"]', 150);
	await go('Dashboard', 'nav a[href="/"]', 150);
	await page.context().close();
}
// A note, really saved: when it is in the list, that it stays there, and that the field is empty again.
for (const [where, route, box] of [['a contact', '/contacts/319/show', 'main'], ['a deal', '/deals/30/show', '[data-slot="dialog-content"]']]) {
	const page = await open(route, { rest: 2500 });
	const text = `Said ${Date.now()}`;
	const field = page.locator(`${box} textarea`).first();
	await field.fill(text);
	await page.evaluate(([box, text]) => (window.__note = [box, text]), [box, text]);
	const seen = await looks(page, () => String([...document.querySelectorAll(`${window.__note[0]} p, ${window.__note[0]} .note-content, ${window.__note[0]} [data-note]`)].some((el) => el.textContent.includes(window.__note[1]))), () => page.locator(box).getByRole('button', { name: 'Add this note' }).click(), 3000);
	say(seen.length === 2 && seen[1][1] === 'true' && seen[1][0] < 750 && (await field.inputValue()) === '', `a note added to ${where}: there once, and stays`, told(seen));
	await page.context().close();
}
{
	const page = await open('/contacts/319/notes/189', { rest: 1500 });
	const at = async (route, selector, path) => {
		await page.goto(origin + route);
		await page.waitForTimeout(700);
		say((await page.locator(selector).count()) > 0 && new URL(page.url()).pathname === path, `${route} shows what the original shows`, new URL(page.url()).pathname);
	};
	await at('/contacts/319/notes/189', 'input[name="first_name"]', '/contacts/319/notes/189');
	await at('/contacts/319/show/more', '#note-text', '/contacts/319/show/more');
	await at('/sales/2/more', 'input[name="first_name"]', '/sales/2/more');
	await at('/deals/30/more', '[data-rfd-droppable-id]', '/deals/30/more');
	await at('/contacts/99999/more', 'main [role="checkbox"]', '/contacts');
	await page.context().close();
}
console.log(failed ? `${failed} failed` : 'all as it must be');
await browser.close();
process.exitCode = failed ? 1 : 0;
