// SLOW=400 delays every script by that many ms.
// What a form shows only sometimes: its required lines, the profile's edit state, the phone's tabs, a select's clear
// button, a new picture. It writes: use a fresh copy of the seed.  node deploy/atomic-crm/tools/forms.mjs [origin]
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
const count = (p, selector) => p.locator(selector).count();
const field = (p, label) => p.getByRole('textbox', { name: label });
// a 40 by 40 red picture
const PICTURE = { name: 'red.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACgAAAAoCAIAAAADnC86AAAAMUlEQVR4nO3NQQ0AAAgEoNN29i9lCx9uUIDMXokSiUQikUgkEolEIpFIJBKJRCJ5sgAXKgFPdeUs3wAAAABJRU5ErkJggg==', 'base64') };
const setPicture = async (p, scope) => {
	await scope.getByRole('button', { name: 'Change' }).first().click();
	const dialog = p.locator('[data-slot="dialog-content"]').filter({ hasText: /Update image/i }).last();
	await dialog.locator('input[type="file"]').setInputFiles(PICTURE);
	await p.waitForTimeout(800);
	await dialog.getByRole('button', { name: /Update image/i }).click();
	await p.waitForTimeout(800);
};

await check('profile: fields only while editing', /^0 inputs, 3 inputs, 0 inputs$/, async () => {
	await go(page, '/profile');
	const n = async () => `${await count(page, 'main input[name$="_name"], main input[name="email"], form input[name="email"]:not(main *)')} inputs`;
	const a = await n();
	await page.getByRole('button', { name: 'Edit' }).click();
	await page.waitForTimeout(400);
	const b = await n();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await page.waitForTimeout(400);
	return `${a}, ${b}, ${await n()}`;
});
await check('profile: what was typed is dropped by Cancel', /^Jane$/, async () => {
	await page.getByRole('button', { name: 'Edit' }).click();
	await field(page, 'First name').fill('Dropped');
	await page.getByRole('button', { name: 'Cancel' }).click();
	await page.getByRole('button', { name: 'Edit' }).click();
	return await field(page, 'First name').inputValue();
});
await check('profile: saved, shown and still an administrator', /^Janet x@y\.zz true Janet$/, async () => {
	await field(page, 'First name').fill('Janet');
	await page.getByRole('button', { name: 'Add' }).click();
	await page.locator('input[name="secondary_emails.0"]').fill('x@y.zz');
	await page.getByRole('button', { name: 'Save' }).click();
	await settle(page);
	const sale = await api('sales?email=eq.janedoe@atomic.dev');
	return `${sale.first_name} ${sale.secondary_emails} ${sale.administrator} ${(await page.locator('main, form').first().innerText()).match(/Janet/)}`;
});
await check('profile: edit again shows what was saved', /^Janet x@y\.zz$/, async () => {
	await page.getByRole('button', { name: 'Edit' }).click();
	const got = `${await field(page, 'First name').inputValue()} ${await page.locator('input[name="secondary_emails.0"]').inputValue()}`;
	await page.getByRole('button', { name: 'Cancel' }).click();
	return got;
});
await check('profile: a new picture is shown', /^blob:|^data:|^\/api/, async () => (await setPicture(page, page.locator('#profile-avatar')), await page.locator('#profile-avatar button img').first().getAttribute('src')));
const required = async (p, open, submit) => {
	await open();
	const before = await p.getByText('Required', { exact: true }).count();
	await submit();
	await p.waitForTimeout(600);
	return `${before} then ${await p.getByText('Required', { exact: true }).count()}`;
};
await check('new contact: required names', /^0 then [2-9]/, () => required(page, () => go(page, '/contacts/create'), () => page.getByRole('button', { name: 'Save', exact: true }).click()));
await check('new company: required name', /^0 then 1/, () => required(page, () => go(page, '/companies/create'), () => page.getByRole('button', { name: /Create Company/ }).click()));
await check('new deal: required name', /^0 then [1-9]/, () => required(page, () => go(page, '/deals/create'), () => page.getByRole('button', { name: 'Save', exact: true }).click()));
await check('new company: a wrong address is refused', /url|valid/i, async () => {
	await go(page, '/companies/create');
	await field(page, 'Name').first().fill('Some company');
	await page.locator('input[name="linkedin_url"]').fill('https://example.com/x');
	await page.getByRole('button', { name: /Create Company/ }).click();
	await page.waitForTimeout(600);
	return (await page.locator('.text-destructive:not([data-slot])').allInnerTexts()).join(' | ');
});
await check('new contact: with a company, saved', /^Pia Company chosen true$/, async () => {
	await go(page, '/contacts/create');
	await field(page, 'First name').fill('Pia');
	await field(page, 'Last name').fill('Formcheck');
	await page.locator('[id$="company_id-trigger"], [id*="company"][role="combobox"]').first().click();
	await page.waitForTimeout(700);
	await page.getByRole('option').nth(1).click();
	await page.waitForTimeout(300);
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await settle(page);
	const contact = await api('contacts?last_name=eq.Formcheck');
	return `${contact.first_name} Company chosen ${contact.company_id !== null}`;
});
await check('a select is cleared', /^1 clear, value ".+" then 0 clear, value ""$/, async () => {
	await go(page, '/companies/52');
	const at = page.locator('[data-select-field]').filter({ has: page.getByRole('button', { name: 'Clear value' }) }).first();
	const id = await at.getAttribute('data-select-field');
	const box = page.locator(`[data-select-field="${id}"]`);
	const look = async () => `${await box.getByRole('button', { name: 'Clear value' }).count()} clear, value "${await box.locator('input').inputValue()}"`;
	const before = await look();
	await box.getByRole('button', { name: 'Clear value' }).click();
	await page.waitForTimeout(300);
	return `${before} then ${await look()}`;
});
await check('a task without a text or contact is refused', /^0 then 2$/, () => required(page, async () => (await go(page, '/'), await page.getByRole('button', { name: /create task|add task/i }).first().click(), await page.waitForTimeout(600)), () => page.locator('#add-task-due').press('Enter')));
await check('merge: the summary comes with the choice', /^0 then 1$/, async () => {
	await go(page, '/contacts/17');
	await page.getByRole('button', { name: /Merge with/ }).click();
	const alert = page.getByText('Warning: Destructive Operation');
	await page.waitForTimeout(900);
	const before = await alert.count();
	await page.locator('#merge-target').click();
	await page.waitForTimeout(900);
	const own = await page.locator('[data-slot="command-list"] [role="option"]').count();
	if (!before) await page.locator('[data-slot="command-list"] [role="option"]').nth(Math.min(1, own - 1)).click();
	await page.waitForTimeout(900);
	return `${before} then ${await alert.count()}`;
});
await check('deals: company filter names its choice', /^Company → (?!Company$).+/, async () => {
	await go(page, '/deals');
	await page.getByRole('button', { name: 'Add filter' }).click();
	await page.locator('[role^="menuitem"]').filter({ hasText: 'Company' }).click();
	await page.waitForTimeout(500);
	const chip = page.locator('button[aria-haspopup]').filter({ hasText: /^\s*Company\s*$/ }).first();
	const id = await chip.getAttribute('id');
	const before = (await chip.innerText()).trim();
	await chip.click();
	await page.waitForTimeout(900);
	await page.getByRole('option').nth(1).click();
	await settle(page);
	return `${before} → ${(await page.locator(`[id="${id}"]`).innerText()).trim()}`;
});
await check("the header's refresh button shows what changed since", /^0 then 1$/, async () => {
	await go(page, '/contacts');
	const id = Number((await page.locator('main a[href^="/contacts/"][href$="/show"]').first().getAttribute('href')).split('/')[2]);
	await page.evaluate((n) => fetch(`/api/rest/contacts?id=eq.${n}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"first_name":"Refreshed"}' }), id);
	const shown = () => page.getByText('Refreshed').count();
	const before = await shown();
	await page.locator('button:has(svg.lucide-rotate-cw)').click();
	await settle(page);
	return `${before} then ${await shown()}`;
});
await check('contacts: a filter carries its mark while it is on', /^0, 1, 2, 0 marks$/, async () => {
	await go(page, '/contacts');
	const filter = (name) => page.getByRole('button', { name, exact: true });
	const marks = () => page.locator('button:has(svg.lucide-circle-x)').count();
	const seen = [await marks()];
	for (const names of [['Hot Hot'], ['vip'], ['Hot Hot', 'vip']]) {
		for (const name of names) {
			await filter(name).first().click();
			await settle(page);
		}
		seen.push(await marks());
	}
	return `${seen.join(', ')} marks`;
});
for (const [route, id, a, b] of [['/contacts', '#contacts-q', 'an', 'na'], ['/companies', '#companies-q', 'an', 'd'], ['/sales', '#sales-q', 'j', 'an'], ['/deals', '#deals-q', 'an', 'd']])
	await check(`${route}: searches while one types, and clears`, /^same same focus 1, then "" 0$/, async () => {
		await go(page, route);
		const field = page.locator(id);
		const clear = page.getByRole('button', { name: 'Clear search' });
		const asked = (text) => (decodeURIComponent(page.url()).includes(`"q":"${text}"`) ? 'same' : page.url());
		await field.click();
		await page.keyboard.type(a, { delay: 60 });
		await settle(page);
		const first = asked(a);
		await page.keyboard.type(b, { delay: 60 });
		await settle(page);
		const got = `${first} ${asked(a + b)} ${(await field.evaluate((el) => el === document.activeElement)) ? 'focus' : 'no focus'} ${await clear.count()}`;
		await clear.click();
		await settle(page);
		return `${got}, then "${(decodeURIComponent(page.url()).match(/"q":"([^"]*)"/) ?? [])[1] ?? ''}" ${await clear.count()}`;
	});
await check('contacts: the pager follows the page', /^1:1 2:2 3:3$/, async () => {
	await go(page, '/contacts');
	const seen = [];
	for (const n of [1, 2, 3]) {
		if (n > 1) await page.getByRole('link', { name: String(n), exact: true }).or(page.getByRole('button', { name: String(n), exact: true })).first().click();
		await settle(page);
		seen.push(`${n}:${(await page.locator('[aria-current="page"]:visible').filter({ hasText: /^\s*\d+\s*$/ }).first().innerText()).trim()}`);
	}
	return seen.join(' ');
});
await check('settings: a tag is edited and deleted', /^(.+) had \1, shown 1, then 0$/, async () => {
	await go(page, '/settings');
	const row = page.locator('#tags .flex.items-center.gap-2').first();
	const name = (await row.locator('span').first().innerText()).trim();
	await row.getByRole('button', { name: 'Edit' }).click();
	const box = page.locator('#tag-edit-name');
	const had = await box.inputValue();
	await box.fill(`${name} two`);
	await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
	await settle(page);
	const shown = await page.locator('#tags').getByText(`${name} two`).count();
	await page.locator('#tags .flex.items-center.gap-2').filter({ hasText: `${name} two` }).getByRole('button', { name: 'Delete' }).click();
	await page.waitForTimeout(7000); // it can be undone for 5 s
	return `${name} had ${had}, shown ${shown}, then ${await page.locator('#tags').getByText(`${name} two`).count()}`;
});
await check('settings: a currency is found by typing and saved', /^EUR – Euro first, chosen EUR, saved EUR$/, async () => {
	await go(page, '/settings');
	await page.locator('#settings-currency').click();
	await page.waitForTimeout(500);
	await page.keyboard.type('eur');
	await page.waitForTimeout(400);
	const first = (await page.locator('#settings-currency-pos [cmdk-item]').first().innerText()).trim();
	await page.keyboard.press('Enter');
	await page.waitForTimeout(400);
	const chosen = (await page.locator('#settings-currency').innerText()).trim();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await settle(page);
	return `${first} first, chosen ${chosen}, saved ${(await api('configuration?id=eq.1')).config.currency}`;
});
await check('a long note opens and closes', /^\d+ cut, then \d+ open, Show less, then \d+ cut$/, async () => {
	await go(page, '/deals/1/show');
	await page.waitForTimeout(500);
	const height = () => page.locator('[data-note]').nth(1).evaluate((el) => Math.round(el.getBoundingClientRect().height));
	const note = page.locator('[data-note]').nth(1);
	const a = await height();
	await note.getByRole('button', { name: 'Read more' }).click();
	await page.waitForTimeout(400);
	const b = await height();
	const label = (await note.getByRole('button', { name: /Show less|Read more/ }).innerText()).trim();
	if (!(b > a) || !(await note.locator('p').first().innerText()).trim()) return `not opened: ${a} ${b}`;
	await note.getByRole('button', { name: 'Show less' }).click();
	await page.waitForTimeout(400);
	const c = await height();
	return c === a ? `${a} cut, then ${b} open, ${label}, then ${c} cut` : `${a} ${b} ${c}`;
});
const row = (label) => phone.locator('[data-edit-row]').filter({ hasText: label }).first();
const retype = async (label, text, key = 'Enter') => {
	await row(label).click();
	await phone.waitForTimeout(400);
	await phone.keyboard.type(text);
	await phone.keyboard.press(key);
	await settle(phone);
};
await check('phone settings: a name is changed in its row, Escape drops it', /^Dropped 0, Janice: Janice true, shown 1$/, async () => {
	await go(phone, '/settings');
	await retype('First name', 'Dropped', 'Escape');
	const dropped = await phone.getByText('Dropped').count();
	await retype('First name', 'Janice');
	const sale = await api('sales?email=eq.janedoe@atomic.dev');
	return `Dropped ${dropped}, Janice: ${sale.first_name} ${sale.administrator}, shown ${await row('First name').getByText('Janice').count()}`;
});
await check('phone settings: another address is added, refused, changed and removed', /^two@y\.zz\|two@y\.zz\|three@y\.zz\|$/, async () => {
	const emails = async () => (await api('sales?email=eq.janedoe@atomic.dev')).secondary_emails.filter((e) => e !== 'x@y.zz').join();
	await retype('Add an email', 'two@y.zz');
	const added = await emails();
	await retype('Add an email', 'not an address');
	const refused = await emails();
	await retype('two@y.zz', 'three@y.zz');
	const changed = await emails();
	await row('three@y.zz').click();
	await phone.waitForTimeout(400);
	await phone.keyboard.press('Backspace');
	await phone.keyboard.press('Enter');
	await settle(phone);
	return [added, refused, changed, await emails()].join('|');
});
const tabTo = async (name) => {
	await page.locator('header nav a').filter({ hasText: new RegExp(`^${name}$`) }).first().click();
	await settle(page);
};
await check('a list comes back as it was left, with its ticked rows', /^(\S+ 1 item selected 1\|){3}$/, async () => {
	await go(page, '/contacts?filter=%7B%22status%22%3A%22hot%22%7D&order=DESC&page=1&perPage=25&sort=last_seen');
	await page.locator('main [role="checkbox"]').first().click();
	await page.waitForTimeout(300);
	const look = async () => `${at(page).includes('"status":"hot"') ? 'hot' : at(page)} ${(await page.getByText(/items? selected/).allInnerTexts()).join()} ${await page.locator('main [role="checkbox"][aria-checked="true"]').count()}|`;
	await tabTo('Dashboard');
	await tabTo('Contacts');
	let got = await look();
	await go(page, '/contacts');
	await page.waitForTimeout(500);
	got += await look();
	await page.reload();
	await settle(page);
	return got + (await look());
});
await check('the board stays filtered behind an open deal and after it', /^(\d+) of \d+, behind \1, after \1$/, async () => {
	await go(page, '/deals?filter=%7B%7D&order=DESC&page=1&perPage=100&sort=index');
	const cards = () => page.locator('[data-rfd-draggable-id]').count();
	const all = await cards();
	await page.locator('#deals-q').fill('an');
	await settle(page);
	const some = await cards();
	await page.locator('[data-rfd-draggable-id]').first().click();
	await settle(page);
	const behind = await cards();
	await page.keyboard.press('Escape');
	await settle(page);
	if (some >= all) return `not filtered: ${some} of ${all}`;
	return `${some} of ${all}, behind ${behind}, after ${await cards()}`;
});
await check('phone: one tab at a time', /^1 tabpanel, 1 tabpanel, 1 tabpanel, 3 different$/, async () => {
	await go(phone, '/contacts/17/show');
	const seen = new Set();
	const n = [];
	for (const name of [/Details/, /task/, /Notes/]) {
		await phone.getByRole('tab', { name }).click();
		await phone.waitForTimeout(400);
		n.push(`${await count(phone, '[role="tabpanel"]')} tabpanel`);
		seen.add((await phone.locator('[role="tabpanel"]').innerText()).slice(0, 80));
	}
	return `${n.join(', ')}, ${seen.size} different`;
});
await check('phone: the edit drawer takes a picture', /^1 (blob:|data:)/, async () => {
	await phone.getByRole('button', { name: /Edit/ }).first().click();
	await phone.waitForTimeout(900);
	await setPicture(phone, phone.locator('body'));
	const img = phone.locator('button[aria-label="Change"] img').last();
	return `${await img.count()} ${await img.getAttribute('src')}`;
});
await check('signing out forgets the lists', /^0 kept, \/contacts 1-25 of \d+$/, async () => {
	await page.locator('header button[aria-haspopup="menu"]').last().click();
	await page.getByRole('menuitem', { name: /log ?out/i }).click();
	await page.waitForURL(/login/);
	const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('RaStoreCRM.')).length);
	await page.getByLabel('Email').fill('janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	await go(page, '/contacts');
	return `${kept} kept, ${at(page)} ${(await page.locator('main').innerText()).match(/\d+-\d+ of \d+/)[0]}`;
});
const guest = await (await browser.newContext()).newPage();
guest.setDefaultTimeout(5000);
await check('set password: without a link', /missing/, async () => (await guest.goto(`${origin}/set-password`), `${await guest.locator('form').count()} form ${await guest.getByText(/tokens are missing/).innerText()}`));
await check('set password: two different ones', /do not match/, async () => {
	await guest.goto(`${origin}/set-password?token=x`);
	await guest.locator('#set-password').fill('a');
	await guest.locator('#set-password-confirm').fill('b');
	await guest.getByRole('button', { name: 'Save' }).click();
	return await guest.locator('p.text-destructive').innerText();
});
await check('forgot password: required', /^0 then 1$/, () => required(guest, () => guest.goto(`${origin}/forgot-password`), () => guest.locator('form button[type="submit"]').click()));

console.log(`${failed} failed; page errors: ${[...errors].join(' | ') || 'none'}`);
await browser.close();
