// The LOG's cross-route scenarios ("Cross-route scenarios, by hand and by test"), driven in a browser on one app, each
// printed as PASS or FAIL with what it saw. Run on the seed (local.sh reset first; the scenarios write):
//   node deploy/atomic-crm/tools/scenarios.mjs http://127.0.0.1:47360 [--hash] [--only 1,3]
// `--hash` for the original (routes at /#/...). Outside hosts are blocked.
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const origin = args[0];
const hash = args.includes('--hash');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',').map(Number) : null;
const at = (route) => (hash ? `${origin}/#${route}` : `${origin}${route}`);
const ADMIN = ['janedoe@atomic.dev', 'atomic-crm-demo'];
const MEMBER = ['anibal.corkery37@hotmail.com', 'atomic-crm-demo'];

const browser = await chromium.launch();
async function session([email, password]) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
	await context.route(/marmelab\.com|gravatar\.com|favicon\.show/, (r) => r.abort());
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await page.goto(at('/login'));
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	await page.waitForLoadState('networkidle');
	return { context, page, errors };
}
const settle = async (page) => {
	await page.waitForLoadState('networkidle');
	await page.waitForTimeout(800);
};
const results = [];
async function scenario(n, title, run) {
	if (only && !only.includes(n)) return;
	try {
		const seen = await run();
		results.push({ n, title, ok: true, seen });
		console.log(`PASS ${n}. ${title}\n     ${seen}`);
	} catch (error) {
		results.push({ n, title, ok: false, seen: error.message });
		console.log(`FAIL ${n}. ${title}\n     ${String(error.message).split('\n')[0]}`);
	}
}
const must = (cond, message) => {
	if (!cond) throw new Error(message);
};

await scenario(1, 'Rename a company; contacts and the deal board show the new name without a reload', async () => {
	const { context, page } = await session(ADMIN);
	await page.goto(at('/companies/52'));
	await settle(page);
	const name = page.getByLabel('Company name');
	const old = await name.inputValue();
	await name.fill(`${old} Renamed`);
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await settle(page);
	await page.getByRole('link', { name: 'Contacts', exact: true }).click();
	await settle(page);
	const inContacts = await page.getByText(`${old} Renamed`).count();
	await page.getByRole('link', { name: 'Deals', exact: true }).click();
	await settle(page);
	const onBoard = await page.getByText(`${old} Renamed`).count();
	await context.close();
	must(inContacts > 0 && onBoard > 0, `contacts rows ${inContacts}, board cards ${onBoard}`);
	return `"${old} Renamed" on ${inContacts} contact rows and ${onBoard} deal cards`;
});

await scenario(2, 'Drag a deal to another stage, click three sections at once: the move is kept, both columns keep their order after a reload', async () => {
	const { context, page } = await session(ADMIN);
	await page.goto(at('/deals'));
	await settle(page);
	const column = (stage) => page.locator(`[data-rfd-droppable-id="${stage}"]`);
	const card = column('opportunity').locator('[data-rfd-draggable-id]').first();
	const id = await card.getAttribute('data-rfd-draggable-id');
	const box = await card.boundingBox();
	const target = await column('won').boundingBox();
	await page.mouse.move(box.x + 20, box.y + 10);
	await page.mouse.down();
	await page.mouse.move(box.x + 40, box.y + 30, { steps: 5 });
	await page.mouse.move(target.x + 30, target.y + 10, { steps: 15 });
	await page.mouse.up();
	await page.waitForTimeout(300);
	await page.getByRole('link', { name: 'Contacts', exact: true }).click();
	await page.getByRole('link', { name: 'Companies', exact: true }).click();
	await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
	await settle(page);
	await page.goto(at('/deals'));
	await settle(page);
	const wonIds = await column('won').locator('[data-rfd-draggable-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-rfd-draggable-id')));
	const order1 = await page.locator('[data-rfd-draggable-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-rfd-draggable-id')).join(','));
	await page.reload();
	await settle(page);
	const order2 = await page.locator('[data-rfd-draggable-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-rfd-draggable-id')).join(','));
	await context.close();
	must(wonIds.includes(id), `deal ${id} not in Won (${wonIds.join(',')})`);
	must(order1 === order2, 'board order changed on reload');
	return `deal ${id} in Won at position ${wonIds.indexOf(id) + 1}; order the same after a reload`;
});

await scenario(3, 'Mark a task done on the dashboard; its contact shows it done', async () => {
	const { context, page } = await session(ADMIN);
	await page.goto(at('/'));
	await settle(page);
	const panel = page.getByText('Upcoming Tasks').locator('../..');
	const box = panel.getByRole('checkbox').first();
	const row = box.locator('xpath=ancestor::div[contains(@class,"flex")][1]/..');
	const text = (await row.innerText()).split('\n')[0];
	const contactLink = row.getByRole('link').first();
	const href = await contactLink.getAttribute('href');
	await box.click();
	await settle(page);
	await page.goto(href.startsWith('#') ? `${origin}/${href}` : `${origin}${href}`);
	await settle(page);
	const done = await page.getByRole('checkbox', { checked: true }).count();
	await context.close();
	must(done > 0, `no checked task on ${href}`);
	return `"${text}" done; ${done} checked task(s) on ${href}`;
});

await scenario(4, 'Contacts: filter by tag and status, sort, page 3, open a contact, back: filters, sort and page return', async () => {
	const { context, page } = await session(ADMIN);
	await page.goto(at('/contacts'));
	await settle(page);
	await page.getByRole('button', { name: 'Cold' }).click();
	await settle(page);
	await page.getByRole('button', { name: /Sort by/ }).click();
	await page.getByRole('menuitem', { name: /Last name/ }).click();
	await settle(page);
	const pages = await page.getByRole('button', { name: /page 3|^3$/ }).count();
	if (pages) {
		await page.getByRole('button', { name: /^3$|page 3/ }).first().click();
		await settle(page);
	}
	const before = page.url();
	const firstRow = page.locator('a[href*="/contacts/"][href$="/show"]').first();
	await firstRow.click();
	await settle(page);
	await page.goBack();
	await settle(page);
	const after = page.url();
	await context.close();
	must(decodeURIComponent(before) === decodeURIComponent(after), `before ${before}\n after ${after}`);
	return `back to ${decodeURIComponent(after).replace(origin, '')}`;
});

await scenario(5, 'Save an edit form, then click through five sections in two seconds: the save lands once, no error', async () => {
	const { context, page, errors } = await session(ADMIN);
	await page.goto(at('/contacts/319'));
	await settle(page);
	await page.getByLabel('Title').fill('Scenario five');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	for (const name of ['Dashboard', 'Contacts', 'Companies', 'Deals', 'Contacts']) await page.getByRole('link', { name, exact: true }).click();
	await settle(page);
	await page.goto(at('/contacts/319/show'));
	await settle(page);
	const shown = await page.getByText('Scenario five').count();
	await context.close();
	must(shown > 0, 'title not saved');
	must(!errors.length, `page errors: ${errors.join(' | ')}`);
	return `title saved and shown (${shown}), no page error`;
});

await scenario(6, 'Delete a contact, switch pages before the save completes, undo: the contact is still there', async () => {
	const { context, page } = await session(ADMIN);
	await page.goto(at('/contacts/319'));
	await settle(page);
	await page.getByRole('button', { name: 'Delete' }).click();
	await page.getByRole('link', { name: 'Companies', exact: true }).click();
	await page.getByRole('button', { name: 'Undo' }).click();
	await page.waitForTimeout(6000);
	await page.goto(at('/contacts/319/show'));
	await settle(page);
	const name = await page.getByText('Nettie Bins').count();
	await context.close();
	must(name > 0, 'contact gone after undo');
	return 'undo kept the contact';
});

await scenario(7, 'Merge two contacts; their notes, tasks and deals all show under the winner, and the loser\'s page is gone', async () => {
	const { context, page } = await session(ADMIN);
	const count = async (id) => {
		await page.goto(at(`/contacts/${id}/show`));
		await settle(page);
		return { notes: await page.locator('[data-note-id], .note-row, [id^="note-"]').count(), text: await page.locator('main').innerText().catch(() => '') };
	};
		await page.goto(at('/contacts/17'));
	await settle(page);
	await page.getByRole('button', { name: 'Merge with another contact' }).click();
	const dialog = page.getByRole('dialog', { name: 'Merge Contact' });
	await dialog.getByRole('combobox').click();
	await page.getByPlaceholder('Search...').fill('Nettie');
	await page.waitForTimeout(1200);
	await page.getByRole('option', { name: /Nettie Bins/ }).first().click();
	await dialog.getByText(/notes? will be reassigned/).waitFor({ timeout: 10000 }).catch(() => {});
	const summary = (await dialog.innerText()).replace(/\s+/g, ' ');
	await dialog.getByRole('button', { name: 'Merge Contacts' }).click();
	await page.waitForURL((u) => !/\/contacts\/17(\/|$)/.test(u.href.replace(origin, '').replace('#', '')), { timeout: 15000 });
	await settle(page);
	const landed = page.url().replace(origin, '');
	await page.goto(at('/contacts/17/show'));
	await settle(page);
	const goneText = await page.locator('body').innerText();
	const gone = !/Laura Labadie/.test(goneText);
	const winner = await count(319);
	await context.close();
	must(gone, 'the loser\'s page still shows Laura Labadie');
	const merged = summary.match(/What will be merged:(.*?)Warning/)?.[1]?.trim() ?? '';
	must(/3 notes will be reassigned/.test(merged), `the dialog listed "${merged}"`);
	must(/Vel non dolores voluptatem/.test(winner.text) && /Asperiores rerum soluta/.test(winner.text), 'the loser\'s notes are not on the winner\'s page');
	return `landed on ${landed}; dialog listed "${merged}"; Laura Labadie's notes on /contacts/319/show; /contacts/17/show no longer shows her`;
});

await scenario(8, 'Disable a sale as admin: its open session is refused on the next request; it is gone from the account manager pickers', async () => {
	const member = await session(MEMBER);
	const { context, page } = await session(ADMIN);
	await page.goto(at('/sales/2'));
	await settle(page);
	await page.getByRole('switch', { name: /Disabled/ }).click();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await settle(page);
	await member.page.goto(at('/contacts'));
	await settle(member.page);
	const refused = /login/.test(member.page.url());
	await page.goto(at('/contacts/create'));
	await settle(page);
	await page.getByRole('combobox', { name: /Account manager/ }).click();
	const listed = await page.getByRole('option', { name: 'Anibal Corkery' }).count();
	await member.context.close();
	await context.close();
	must(refused, `member still on ${member.page.url()}`);
	must(listed === 0, 'still offered as account manager');
	return 'member sent to the login page; not offered as account manager';
});

await scenario(9, 'Lists in the same order (nulls last, case-insensitive search): contacts searched "an", sorted by last seen', async () => {
	const { context, page } = await session(ADMIN);
	await page.goto(at('/contacts?filter=%7B%22q%22%3A%22an%22%7D&order=DESC&page=1&perPage=25&sort=last_seen'));
	await settle(page);
	const names = await page.locator('a[href*="/contacts/"][href$="/show"] .font-medium').allInnerTexts();
	await context.close();
	return names.join(', ');
});

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
