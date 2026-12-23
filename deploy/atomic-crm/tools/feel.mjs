// How soon each side answers what a person does, with the same delay added to every request of both (100 ms unless told):
// from the press to the first frame that shows a reaction, and to the last. Nothing is saved on the original.
//   node deploy/atomic-crm/tools/feel.mjs [--delay=100] [--runs=3] [--only=text] [--old|--new] [--phone] [--steps]
// --steps: not how soon but in how many pieces: each time the text, the number of elements or the height of what opened (or of
// the page's part) changes after it first shows, with the time of each. A thing that is there at once has one.
import { launch } from './browser.mjs';
import { HOSTS, picture } from './pictures.mjs';

const PICTURES = ['*://*marmelab.com/*', '*://*gravatar.com/*', '*://*favicon.show/*'];

const arg = (name, or) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? or;
const DELAY = Number(arg('delay', 100));
const RUNS = Number(arg('runs', 3));
const only = arg('only');
const PHONE = process.argv.includes('--phone');
const STEPS = process.argv.includes('--steps');
const SIDES = [['old', process.env.OLD ?? 'http://localhost:47351/#'], ['new', process.env.NEW ?? 'http://127.0.0.1:47360']].filter(([side]) => !process.argv.includes('--old') && !process.argv.includes('--new') || process.argv.includes(`--${side}`));
const DIALOG = '[data-slot="dialog-content"], [data-slot="sheet-content"], [data-slot="drawer-popup"]';
const MENU = '[data-slot="dropdown-menu-content"]';
const LIST = '[data-slot="select-content"]';
const POPOVER = '[data-slot="popover-content"]';

/** In the page: from the next press or key, each frame's look at what `sel` finds (`open`, `close`), or at its text and states (`change`). */
const arm = ([kind, sel, quiet]) => {
	window.__feel = new Promise((done) => {
		let t0;
		for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => (t0 ??= performance.now()), { capture: true, once: true });
		const all = () => [...document.querySelectorAll(sel)];
		const shown = (el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 0;
		const opacity = (el) => { let o = 1; for (let at = el; at; at = at.parentElement) o *= Number(getComputedStyle(at).opacity); return o; };
		// a tab of a bar answers by its colour
		const lit = () => (sel === 'body' ? [...document.querySelectorAll('nav a')].map((a) => a.className).join() : '');
		const look = () => lit() + all().map((el) => `${el.innerText}|${[...el.querySelectorAll('*'), el].map((x) => ['aria-checked', 'aria-selected', 'aria-pressed', 'data-checked', 'aria-expanded', 'data-active'].map((a) => x.getAttribute(a) ?? '').join('') + (x.matches('button, a') ? /bg-secondary|border-secondary/.test(x.className) : '')).join('')}`).join('#');
		const was = kind === 'change' ? look() : '';
		const held = new Set(all().filter(shown));
		let first, last, faded = 0, seen = was, top, still = 0;
		// a drawer or sheet comes and goes by sliding; it may stand below the page for some frames first
		const slides = (el) => { const now = Math.round(el.getBoundingClientRect().top); const moved = top !== undefined && now !== top; top = now; still = moved ? 0 : still + 1; return moved; };
		window.__again = () => {
			t0 = first = last = top = undefined;
			faded = still = 0;
			seen = kind === 'change' ? look() : '';
			held.clear();
			for (const el of all().filter(shown)) held.add(el);
			for (const type of ['pointerdown', 'keydown', 'pointerup']) addEventListener(type, () => (t0 ??= performance.now()), { capture: true, once: true });
		};
		const frame = () => {
			if (t0 === undefined) return void requestAnimationFrame(frame);
			const now = Math.round(performance.now() - t0);
			if (kind === 'close') {
				const el = [...held].find((e) => e.isConnected && shown(e)) ?? all().find((e) => shown(e) && !e.closest('[data-starting-style]'));
				const o = el ? opacity(el) : 0;
				if (first === undefined && (!el || o < 0.98 || el.hasAttribute('data-closed'))) first = now;
				if (el && ((o < 0.97 && o > 0.03) || (/drawer|sheet/.test(sel) && slides(el)))) { faded++; first ??= now; }
				if (!el) return done({ first, last: now, faded: faded > 1 });
			} else if (kind === 'open') {
				const el = all().find((e) => shown(e) && !held.has(e));
				if (el && first === undefined) first = now;
				const moves = el && /drawer|sheet/.test(sel) && slides(el);
				if (el && (opacity(el) < 0.97 || moves)) faded++;
				if (el && opacity(el) >= 0.97 && (!/drawer|sheet/.test(sel) || (still > 3 && el.getBoundingClientRect().top < innerHeight))) return done({ first, last: now, faded: faded > 1 });
			} else {
				const at = look();
				if (at !== seen) { first ??= now; last = now; seen = at; }
				if (last !== undefined && now - last > (quiet ?? 700)) return done({ first, last });
			}
			if (now > 5000) return done({ first: first ?? 'none', last: 'over 5 s' });
			requestAnimationFrame(frame);
		};
		requestAnimationFrame(frame);
	});
};

/** In the page: every look of what opened, or of the page's part, from the press on, for `ms`. */
const watch = ([kind, sel, ms]) => {
	window.__looks = new Promise((done) => {
		let t0;
		const press = () => (t0 ??= performance.now());
		for (const type of ['pointerdown', 'keydown']) addEventListener(type, press, { capture: true, once: true });
		const shown = (el) => el.checkVisibility({ visibilityProperty: true }) && el.offsetWidth > 0;
		const held = new Set(document.querySelectorAll(sel));
		const one = () => { const all = [...document.querySelectorAll(sel)].filter(shown); return kind === 'open' ? all.filter((e) => !held.has(e)).at(-1) : all[0]; };
		const look = () => { const el = one(); return el ? { text: el.innerText.replace(/\s+/g, ' ').trim(), nodes: [...el.querySelectorAll('*')].filter((e) => e.checkVisibility()).length, height: el.scrollHeight } : null; };
		const same = (a, b) => (a && b ? a.text === b.text && a.nodes === b.nodes && Math.abs(a.height - b.height) < 2 : a === b);
		let was = kind === 'open' ? null : look();
		const looks = [];
		window.__watchAgain = () => { t0 = undefined; was = kind === 'open' ? null : look(); looks.length = 0; held.clear(); for (const e of document.querySelectorAll(sel)) held.add(e); for (const type of ['pointerdown', 'keydown', 'pointerup']) addEventListener(type, press, { capture: true, once: true }); };
		const frame = () => {
			if (t0 !== undefined) {
				const now = look();
				if (!same(now, was)) { was = now; if (now) looks.push({ at: Math.round(performance.now() - t0), text: now.text.length, nodes: now.nodes, height: now.height, words: now.text }); }
				if (performance.now() - t0 > ms) return done(looks);
			}
			requestAnimationFrame(frame);
		};
		requestAnimationFrame(frame);
	});
};

/** What a step does before its own press is not timed: from here on it is. */
const again = (page) => page.evaluate(() => (window.__again?.(), window.__watchAgain?.()));
const press = (locator) => async (page) => {
	const el = locator(page);
	await el.scrollIntoViewIfNeeded();
	const b = await el.boundingBox();
	await page.mouse.move(b.x + Math.min(b.width / 2, 60), b.y + b.height / 2);
	// a person's pointer rests before it presses
	await page.waitForTimeout(120);
	await page.mouse.down();
	await page.mouse.up();
};
const outside = async (page) => { await page.mouse.move(12, 560); await page.waitForTimeout(60); await page.mouse.down(); await page.mouse.up(); };
const key = (k) => (page) => page.keyboard.press(k);
const button = (name, exact = true) => press((p) => p.getByRole('button', { name, exact }).first());
const inDialog = (name) => press((p) => p.locator(DIALOG).last().getByRole('button', { name, exact: true }).first());
const X = press((p) => p.locator(DIALOG).last().getByRole('button', { name: 'Close', exact: true }).last());
const card = (n) => press((p) => p.locator('[data-rfd-draggable-id]').nth(n));
const link = (name) => press((p) => p.locator('header').getByRole('link', { name, exact: true }).first());
const item = (name) => press((p) => p.locator(`${MENU}`).getByRole('menuitem', { name }).first());

const tap = (locator) => async (page) => { const el = locator(page); await el.scrollIntoViewIfNeeded(); await el.tap(); };
const tapped = (name, exact = true) => tap((p) => p.getByRole('button', { name, exact }).first());
const bar = (name) => tap((p) => p.getByRole('navigation', { name: 'CRM navigation' }).getByRole('link', { name }));
const chosen = (name) => tap((p) => p.locator(MENU).getByRole('menuitem', { name }).first());
const above = async (page) => { await page.touchscreen.tap(195, 30); };
const shut = tap((p) => p.locator(DIALOG).last().getByRole('button', { name: 'Close', exact: true }).last());
const PHONES = [
	['/', [
		['bar: Contacts', 'change', 'body', bar(/Contacts/)], ['bar: Tasks', 'change', 'body', bar(/Tasks/)], ['bar: Home', 'change', 'body', bar(/Dashboard/)],
		['Create opens', 'open', MENU, tapped('Create')], ['Create: outside', 'close', MENU, above],
		[, 'open', MENU, tapped('Create')], ['Create: Contact, its drawer', 'open', DIALOG, chosen(/Contact/)], ['new contact: Close', 'close', DIALOG, shut],
		[, 'open', MENU, tapped('Create')], ['Create: Note, its drawer', 'open', DIALOG, chosen(/Note/)], ['new note: Close', 'close', DIALOG, shut],
		[, 'open', MENU, tapped('Create')], ['Create: Task, its drawer', 'open', DIALOG, chosen(/Task/)], ['new task: Close', 'close', DIALOG, shut],
		['Search opens', 'open', DIALOG, tapped('Search', false)], ['Search: Close', 'close', DIALOG, key('Escape')],
	]],
	['/contacts', [
		['Add filter opens', 'open', DIALOG, tapped('Add filter')], ['Add filter: outside', 'close', DIALOG, above],
		[, 'open', DIALOG, tapped('Add filter')], ['Add filter: X', 'close', DIALOG, shut],
		['a contact opens', 'change', 'body', tap((p) => p.locator('main a[href*="/contacts/"][href*="/show"]').nth(1))],
	]],
	['/contacts/17/show', [
		['tab Tasks', 'change', 'main', tap((p) => p.getByRole('tab', { name: /task/i }))], ['tab Details', 'change', 'main', tap((p) => p.getByRole('tab', { name: 'Details' }))], ['tab Notes', 'change', 'main', tap((p) => p.getByRole('tab', { name: /note/i }))],
		['Edit, its drawer', 'open', DIALOG, tapped('Edit')], ['Edit: Close', 'close', DIALOG, shut],
	]],
	['/tasks', [
		['a task ticked, its box', 'change', 'main', tap((p) => p.getByRole('checkbox').first())],
		[, 'open', MENU, tapped('task actions')], ['a task: Edit, its drawer', 'open', DIALOG, chosen(/Edit/)], ['a task: Close', 'close', DIALOG, shut],
	]],
	['/settings', [['bar: Contacts from settings', 'change', 'body', bar(/Contacts/)]]],
];

/** route, then steps: [what, kind, selector, act, quiet?]; a step without a name only sets the scene. */
const SETS = [
	['/deals', [
		['New Deal opens', 'open', DIALOG, press((p) => p.getByRole('link', { name: 'New Deal' }))], ['New Deal: outside', 'close', DIALOG, outside],
		['New Deal opens again', 'open', DIALOG, press((p) => p.getByRole('link', { name: 'New Deal' }))], ['New Deal: X', 'close', DIALOG, X],
		[, 'open', DIALOG, press((p) => p.getByRole('link', { name: 'New Deal' }))], ['New Deal: Escape', 'close', DIALOG, key('Escape')],
		['a deal opens', 'open', DIALOG, card(0)], ['a deal: outside', 'close', DIALOG, outside],
		['the same deal opens again', 'open', DIALOG, card(0)], ['a deal: X', 'close', DIALOG, X],
		['another deal opens', 'open', DIALOG, card(3)], ['a deal: Escape', 'close', DIALOG, key('Escape')],
		[, 'open', DIALOG, card(1)], ['a deal: Edit', 'change', DIALOG, press((p) => p.locator(DIALOG).getByRole('link', { name: 'Edit' }))], ['deal edit: outside', 'close', DIALOG, outside],
		[, 'open', DIALOG, card(1)], [, 'change', DIALOG, press((p) => p.locator(DIALOG).getByRole('link', { name: 'Edit' }))], ['deal edit: Escape', 'close', DIALOG, key('Escape')],
		['Add filter opens', 'open', MENU, button('Add filter')], ['Add filter: Escape', 'close', MENU, key('Escape')],
		[, 'open', MENU, button('Add filter')], ['Add filter: Company', 'change', 'main form', press((p) => p.getByRole('menuitemcheckbox', { name: 'Company' }))],
		['Account manager opens', 'open', POPOVER, press((p) => p.getByRole('combobox', { name: 'Account manager' }))], ['Account manager: outside', 'close', POPOVER, outside],
		[, 'open', POPOVER, press((p) => p.getByRole('combobox', { name: 'Account manager' }))], ['Account manager: a choice, the field', 'change', 'main form', press((p) => p.getByRole('option', { name: 'Lori Feest' }))],
		['Clear value, the board', 'change', '[data-rfd-droppable-id]', button('Clear value')],
		['a deal let go over another column, the board', 'change', '[data-rfd-droppable-id]', async (page) => {
			const from = await page.locator('[data-rfd-droppable-id="opportunity"] [data-rfd-draggable-id]').first().boundingBox();
			const to = await page.locator('[data-rfd-droppable-id="won"]').boundingBox();
			await page.mouse.move(from.x + 40, from.y + 30);
			await page.mouse.down();
			await page.mouse.move(from.x + 80, from.y + 60, { steps: 4 });
			await page.mouse.move(to.x + 60, to.y + 60, { steps: 8 });
			await page.waitForTimeout(300);
			await again(page);
			await page.mouse.up();
		}],
		[, 'open', DIALOG, press((p) => p.getByRole('link', { name: 'New Deal' }))], ['New Deal: Save, empty', 'change', DIALOG, inDialog('Save')], [, 'close', DIALOG, key('Escape')],
		[, 'open', DIALOG, card(1)], ['a deal: a note added', 'change', DIALOG, async (page) => { await page.locator(DIALOG).locator('textarea').first().fill('A note from the tools'); await again(page); await inDialog('Add this note')(page); }], ['a deal: Archive', 'close', DIALOG, inDialog('Archive')],
	]],
	['/', [
		['tab Contacts', 'change', 'header nav, main', link('Contacts')], ['tab Companies', 'change', 'header nav, main', link('Companies')], ['tab Deals', 'change', 'header nav, main', link('Deals')], ['tab Contacts again', 'change', 'header nav, main', link('Contacts')], ['tab Dashboard', 'change', 'header nav, main', link('Dashboard')],
		['Search opens', 'open', DIALOG, button('Search')], ['Search: outside', 'close', DIALOG, outside], [, 'open', DIALOG, button('Search')], ['Search: Escape', 'close', DIALOG, key('Escape')],
		['Toggle theme opens', 'open', MENU, button('Toggle theme')], ['Toggle theme: outside', 'close', MENU, outside], [, 'open', MENU, button('Toggle theme')], ['Dark chosen', 'close', MENU, item('Dark')],
		['user menu opens', 'open', MENU, press((p) => p.locator('header button[aria-haspopup="menu"]').last())], ['user menu: Escape', 'close', MENU, key('Escape')],
		['Create task opens', 'open', DIALOG, button('Create task')], ['Create task: type opens', 'open', LIST, press((p) => p.locator(DIALOG).locator('[data-slot="select-trigger"]').first())], ['Create task: a type chosen', 'close', LIST, press((p) => p.getByRole('option', { name: 'Demo', exact: true }))],
		['Create task: contact opens', 'open', POPOVER, press((p) => p.locator(DIALOG).locator('button[aria-haspopup="dialog"]').first())], ['Create task: contact Escape', 'close', POPOVER, key('Escape')],
		['Create task: outside', 'close', DIALOG, outside], [, 'open', DIALOG, button('Create task')], ['Create task: X', 'close', DIALOG, X], [, 'open', DIALOG, button('Create task')], ['Create task: Escape', 'close', DIALOG, key('Escape')],
		['task actions opens', 'open', MENU, button('task actions')], ['task actions: Edit', 'open', DIALOG, item('Edit')], ['Edit task: outside', 'close', DIALOG, outside],
['a task ticked, its box', 'change', 'main [role="checkbox"]', press((p) => p.locator('main [role="checkbox"]').first())],
	]],
	['/contacts', [
		['Sort menu opens', 'open', MENU, button('Sort by', false)], ['Sort menu: outside', 'close', MENU, outside], [, 'open', MENU, button('Sort by', false)], ['Sort by first name, the list', 'change', 'main', item(/First name/)],
		['filter Warm, its button', 'change', 'main button:has-text("Warm")', button('Warm', false)], ['filter Warm off, the list', 'change', 'main', button('Warm', false)],
		['page 3', 'change', 'main', press((p) => p.locator('nav[aria-label="pagination"]').getByText('3', { exact: true }))],
		['rows per page opens', 'open', LIST, press((p) => p.locator('main [data-slot="select-trigger"]').first())], ['50 rows, the list', 'change', 'main', press((p) => p.getByRole('option', { name: '50', exact: true }))],
		['a row ticked', 'change', 'main', press((p) => p.locator('main [role="checkbox"]').nth(2))],
		['typing in Search, the list', 'change', 'main', async (page) => { await page.getByPlaceholder(/Search name/).click(); await page.waitForTimeout(50); await page.keyboard.type('Ma'); }],
	]],
	['/contacts/17/show', [
		['Add tag opens', 'open', MENU, button('Add tag')], ['Add tag: Escape', 'close', MENU, key('Escape')],
		['Add task opens', 'open', DIALOG, button('Add task')], ['Add task: outside', 'close', DIALOG, outside],
		['status opens', 'open', LIST, press((p) => p.locator('main [data-slot="select-trigger"]').last())], ['status: Escape', 'close', LIST, key('Escape')],
		['status: Hot chosen, the field', 'change', 'main [data-slot="select-trigger"]', async (page) => { await press((p) => p.locator('main [data-slot="select-trigger"]').last())(page); await page.waitForTimeout(350); await again(page); await press((p) => p.getByRole('option', { name: 'Hot', exact: true }))(page); }],
		[, 'open', MENU, button('Add tag')], ['a tag added', 'change', 'main', item('vip')],
		['a note added', 'change', 'main', async (page) => { await page.locator('main textarea').first().fill('A note from the tools'); await again(page); await button('Add this note')(page); }],
		[, 'open', DIALOG, button('Add task')], ['Add task: Save, the dialog', 'close', DIALOG, async (page) => { await page.locator(DIALOG).locator('textarea, input[name="text"]').first().fill('From the tools'); await again(page); await inDialog('Save')(page); }],
		['Edit contact', 'change', 'main', press((p) => p.getByRole('link', { name: /Edit contact/ }).first())],
	]],
	['/contacts/17/show', [
		['a note: Edit', 'change', 'main', async (page) => { await page.locator('main textarea').first().scrollIntoViewIfNeeded(); await page.getByText(/added a note/).nth(1).hover(); await page.waitForTimeout(300); await again(page); await button('Edit note')(page); }],
		['a note: Save, the note', 'change', 'main', async (page) => { const box = page.locator('main form textarea').last(); await box.fill('Changed by the tools'); await again(page); await press((p) => p.locator('main form').last().getByRole('button', { name: /Save|Update note/ }))(page); }],
		['a note: Delete', 'change', 'main', async (page) => { await page.getByText(/added a note/).nth(1).hover(); await page.waitForTimeout(300); await again(page); await button('Delete note')(page); }],
	]],
	['/contacts/17', [
		['Merge opens', 'open', DIALOG, button(/^\s*Merge with/, false)], ['Merge: outside', 'close', DIALOG, outside], [, 'open', DIALOG, button(/^\s*Merge with/, false)], ['Merge: Cancel', 'close', DIALOG, inDialog('Cancel')],
		['contact form: Save', 'change', 'main, [data-sonner-toaster]', async (page) => { await page.getByLabel('Title').first().fill('Changed'); await again(page); await button('Save')(page); }],
	]],
	// from its page, as a person comes: Cancel goes back one page
	['/contacts/17/show ', [
		[, 'change', 'main', press((p) => p.getByRole('link', { name: /Edit contact/ }).first())],
		['contact form: Cancel', 'change', 'main', button('Cancel')],
	]],
	['/companies/52/show', [
		[, 'change', 'main', press((p) => p.getByRole('link', { name: /Edit company|Edit/ }).first())], ['company form: Save', 'change', 'main, [data-sonner-toaster]', async (page) => { await page.waitForTimeout(500); await page.getByLabel('Website').first().fill('https://example.com'); await again(page); await button('Save')(page); }],
	]],
	['/ ', [
		[, 'open', MENU, button('task actions')], ['a task: Postpone to tomorrow', 'change', 'main', item(/tomorrow/)],
		[, 'open', MENU, button('task actions')], ['a task: Delete', 'change', 'main', item(/Delete/)],
	]],
	['/sales', [
		['a user opens', 'change', 'main', press((p) => p.locator('main tbody tr').nth(1).locator('td').nth(1))],
	]],
	['/settings ', [
		['settings: Save', 'change', 'main, [data-sonner-toaster]', async (page) => { await page.getByLabel('App Title').fill('Another'); await again(page); await button('Save')(page); }],
	]],
	['/companies', [
		['a company opens', 'change', 'main', press((p) => p.locator('main a[href*="/companies/"][href*="/show"]').nth(2))], ['tab contacts', 'change', 'main', press((p) => p.getByRole('tab', { name: /contacts/ }))], ['tab Activity', 'change', 'main', press((p) => p.getByRole('tab', { name: 'Activity' }))],
		['Back to the list', 'change', 'main', link('Companies')], ['filter 1 employee', 'change', 'main', button('1 employee', false)],
	]],
	['/settings', [
		['Edit tag opens', 'open', DIALOG, button('Edit')], ['Edit tag: outside', 'close', DIALOG, outside], ['a sector added, its row', 'change', 'main', button('Add')],
		['logo Change opens', 'open', DIALOG, button('Change')], ['logo: X', 'close', DIALOG, X], ['currency opens', 'open', POPOVER, press((p) => p.locator('main [role="combobox"]').first())], ['currency: Escape', 'close', POPOVER, key('Escape')],
	]],
];

/**
 * A save is answered here, as either side's server would answer it, after the same wait, and so is a picture; neither database
 * is written. Asked of the browser itself: Playwright's `route` switches the browser's cache off, and then what a page has
 * fetched ahead is fetched again at the press.
 */
async function answerHere(page, saves) {
	const cdp = await page.context().newCDPSession(page);
	const wait = () => new Promise((ok) => setTimeout(ok, DELAY));
	const answer = async ({ requestId, request }) => {
		const url = new URL(request.url);
		const fulfill = (responseCode, headers, body) => cdp.send('Fetch.fulfillRequest', { requestId, responseCode, responseHeaders: Object.entries({ 'access-control-allow-origin': '*', ...headers }).map(([name, value]) => ({ name, value })), body: Buffer.from(body).toString('base64') });
		if (HOSTS.test(url.hostname)) {
			await wait();
			return fulfill(200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=3600' }, picture(request.url));
		}
		if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return cdp.send('Fetch.continueRequest', { requestId });
		await wait();
		const headers = Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name.toLowerCase(), value]));
		const sent = JSON.parse(request.postData || '{}');
		let row = { id: 99999, created_at: new Date().toISOString(), ...(Array.isArray(sent) ? sent[0] : sent) };
		if (request.method === 'PATCH' && url.searchParams.get('id')) {
			const read = new URL(url);
			read.search = `?id=${url.searchParams.get('id')}`;
			const cookie = (await page.context().cookies(read.href)).map((c) => `${c.name}=${c.value}`).join('; ');
			const asked = Object.fromEntries(Object.entries(headers).filter(([h]) => ['authorization', 'apikey', 'accept-profile'].includes(h)));
			const got = await fetch(read, { headers: { ...asked, cookie } }).then((r) => r.json()).catch(() => []);
			row = { ...(Array.isArray(got) ? got[0] : got), ...sent };
		}
		return fulfill(request.method === 'POST' ? 201 : 200, { 'access-control-expose-headers': '*', 'content-type': 'application/json' }, JSON.stringify(/vnd\.pgrst\.object/.test(headers.accept ?? '') ? row : [row]));
	};
	cdp.on('Fetch.requestPaused', (event) => void answer(event).catch(() => {}));
	await cdp.send('Fetch.enable', { patterns: [...PICTURES, ...(saves ? ['*/rest/v1/*', '*/api/rest/*'] : [])].map((urlPattern) => ({ urlPattern })) });
	return cdp;
}

const out = new Map();
const browser = await launch();
for (const [side, origin] of SIDES) for (let run = 0; run < RUNS; run++) {
	const context = await browser.newContext({ ...(PHONE ? { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1400, height: 900 } }), timezoneId: 'America/Chicago' });
	const page = await context.newPage();
	const signIn = await answerHere(page, false);
	page.setDefaultTimeout(6000);
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill('janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	await page.waitForTimeout(1500);
	await signIn.detach();
	const cdp = await answerHere(page, true);
	await cdp.send('Network.enable');
	await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: DELAY, downloadThroughput: -1, uploadThroughput: -1 });
	if (STEPS && (!only || 'opened by its address'.includes(only))) {
		// Pages opened by their address: every look from the first one with something in it.
		await context.addInitScript(() => {
			window.__first = [];
			let was = '';
			const frame = () => {
				const el = document.querySelector('#root, body > div');
				if (el && el.offsetHeight) {
					const nodes = [...el.querySelectorAll('*')].filter((e) => e.checkVisibility()).length;
					const now = `${el.innerText}|${nodes}|${Math.round(el.scrollHeight / 2)}`;
					if (now !== was && nodes > 3) window.__first.push({ at: Math.round(performance.now()), nodes, height: el.scrollHeight, words: el.innerText.replace(/\s+/g, ' ') });
					was = now;
				}
				requestAnimationFrame(frame);
			};
			requestAnimationFrame(frame);
		});
		for (const route of ['/', '/contacts', '/contacts/17/show', '/contacts/create', '/companies', '/companies/52/show', '/companies/52/show/contacts', '/deals', '/tasks', '/settings', '/profile', '/sales', '/sales/2', '/changelog'].filter((r) => (PHONE ? !/compan|deals|sales|create/.test(r) : r !== '/tasks'))) {
			await page.goto('about:blank');
			await page.goto(origin + route);
			await page.waitForTimeout(3000 + DELAY * 10);
			const row = `${route} opened by its address`;
			((out.get(row) ?? out.set(row, { kind: 'load' }).get(row))[side] ??= []).push(await page.evaluate(() => window.__first));
		}
	}
	for (const [route, steps] of PHONE ? PHONES : SETS) {
		if (only && !steps.some(([name]) => name?.includes(only)) && !route.includes(only)) continue;
		await page.goto('about:blank');
		await page.goto(origin + route.trim());
		await page.waitForTimeout(2500 + DELAY * 6);
		for (const [name, kind, sel, act, quiet] of steps) {
			const row = name && `${route} ${name}`;
			try {
				if (STEPS) {
					if (kind === 'close') { await act(page); await page.waitForTimeout(600); continue; }
					await page.evaluate(watch, [kind, /^tab |^bar/.test(name ?? '') || sel === 'body' ? '#root, body > div' : sel.split(', [data-sonner')[0], 1600 + DELAY * 10]);
					await act(page);
					const looks = await Promise.race([page.evaluate(() => window.__looks), page.waitForTimeout(12000).then(() => [])]);
					if (row) ((out.get(row) ?? out.set(row, { kind }).get(row))[side] ??= []).push(looks);
					await page.waitForTimeout(200);
					continue;
				}
				await page.evaluate(arm, [kind, sel.replace(/:has-text.*| >> nth.*/, ''), quiet]);
				await act(page);
				const r = await Promise.race([page.evaluate(() => window.__feel), page.waitForTimeout(7000).then(() => ({ first: 'none', last: 'over 5 s' }))]);
				if (row) ((out.get(row) ?? out.set(row, { kind }).get(row))[side] ??= []).push(r ?? { first: 'not measured', last: 'the page was replaced' });
			} catch (error) {
				if (row) ((out.get(row) ?? out.set(row, { kind }).get(row))[side] ??= []).push({ first: 'failed', last: error.message.split('\n')[0].slice(0, 60) });
			}
			await page.waitForTimeout(450);
		}
	}
	await context.close();
}
await browser.close();
if (STEPS) {
	const middle = (runs) => [...(runs ?? [])].filter(Array.isArray).sort((a, b) => a.length - b.length)[Math.floor((runs?.length ?? 1) / 2)] ?? [];
	const tell = (looks) => looks.map((l) => `${l.at}: ${l.nodes} el, ${l.height} px`).join(' → ') || 'nothing';
	if (process.env.LOOKS) (await import('node:fs')).writeFileSync(process.env.LOOKS, JSON.stringify([...out], null, 1));
	console.log(`content steps, middle of ${RUNS}, ${DELAY} ms added to every request\n| what | original | port | steps | |\n| --- | --- | --- | --- | --- |`);
	for (const [name, { old, new: neu }] of out) {
		const [a, b] = [middle(old), middle(neu)];
		console.log(`| ${name} | ${a.length} | ${b.length} | ${b.length > 1 ? `original ${tell(a)}; port ${tell(b)}` : ''} | ${old && neu && b.length > a.length ? 'IN PIECES' : ''} |`);
	}
	process.exit(0);
}
const mid = (list) => { const n = list.filter((x) => typeof x === 'number').sort((a, b) => a - b); return n.length * 2 > list.length ? n[Math.floor(n.length / 2)] : (list.find((x) => typeof x !== 'number') ?? '-'); };
const cell = (rs) => (rs ? `${mid(rs.map((r) => r.first))} / ${mid(rs.map((r) => r.last))}${rs.some((r) => 'faded' in r) ? (rs.filter((r) => r.faded).length * 2 > rs.length ? ' fades' : ' at once') : ''}` : '-');
console.log(`first reaction / done in ms, middle of ${RUNS}, ${DELAY} ms added to every request\n| what | original | port | |\n| --- | --- | --- | --- |`);
for (const [name, { old, new: neu }] of out) {
	const [a, b] = [old, neu].map((rs) => rs && mid(rs.map((r) => r.first)));
	const late = typeof a === 'number' && (typeof b !== 'number' || b > a + 34);
	console.log(`| ${name} | ${cell(old)} | ${cell(neu)} | ${late ? 'LATER' : old?.some((r) => r.faded) && !neu?.some((r) => r.faded) ? 'NO FADE' : ''} |`);
}
// A middle hides what happens now and then: the rows of which one run was much later than another.
for (const [name, sides] of out) for (const [side, rs] of Object.entries(sides)) {
	const firsts = Array.isArray(rs) ? rs.map((r) => r.first).filter((x) => typeof x === 'number') : [];
	if (firsts.length && Math.max(...firsts) - Math.min(...firsts) > 60) console.log(`uneven: ${name}, ${side === 'old' ? 'original' : 'port'}: ${firsts.join(', ')}`);
}
