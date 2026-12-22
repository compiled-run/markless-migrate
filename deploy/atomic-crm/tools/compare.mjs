// A quick look at both sides, page by page: the accessibility tree, and the place and style of every visible element
// that holds text, a picture or a control. Not the check: it clicks nothing and accepts nothing. It only reads.
//   node deploy/atomic-crm/tools/compare.mjs [--phone] [--member] [--full] [--open] [route...]
// `--open` compares what the pages' menus, dialogs and drawers show once opened instead; it opens them, and saves nothing.
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const given = args.filter((a) => !a.startsWith('--'));
const ROUTES = has('--phone')
	? ['/', '/contacts', '/contacts/17/show', '/contacts/17/show?tab=tasks', '/contacts/17/show?tab=details', '/contacts/17/notes/373', '/companies/52/show', '/tasks', '/settings', '/changelog', '/deals', '/nowhere']
	: ['/', '/contacts', '/contacts/17/show', '/contacts/17', '/contacts/create', '/companies', '/companies/52/show', '/companies/52', '/companies/create', '/deals', '/deals/1/show', '/deals/1', '/deals/create', '/sales', '/sales/2', '/sales/create', '/settings', '/profile'];
const WHO = has('--member') ? 'anibal.corkery37@hotmail.com' : 'janedoe@atomic.dev';
const SIDES = [['old', process.env.OLD ?? 'http://localhost:47350/#'], ['new', 'http://127.0.0.1:47360']];
const browser = await chromium.launch();
const pages = {};
for (const [side, origin] of SIDES) {
	const context = await browser.newContext(has('--phone') ? { viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true, timezoneId: 'UTC' } : { viewport: { width: 1280, height: 800 }, timezoneId: 'UTC' });
	await context.route(/marmelab\.com|gravatar\.com|favicon\.show/, (r) => r.abort());
	const page = await context.newPage();
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill(WHO);
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	pages[side] = page;
}
const read = () => {
	const PROPS = ['color', 'backgroundColor', 'fontSize', 'fontWeight', 'lineHeight', 'padding', 'margin', 'borderColor', 'borderWidth', 'borderRadius', 'display', 'cursor', 'opacity', 'textAlign', 'whiteSpace', 'boxShadow', 'pointerEvents', 'gap'];
	const out = [];
	for (const el of document.querySelectorAll('body *')) {
		if (!el.getClientRects().length || el.closest('svg') !== null && el.tagName !== 'svg') continue;
		const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
		if (!own && !el.matches('svg, img, input, textarea, button, a, hr, [role="separator"], [data-slot="separator"], [data-slot="avatar"], [data-slot="card"], form')) continue;
		const r = el.getBoundingClientRect();
		const s = getComputedStyle(el);
		const name = own || el.getAttribute('aria-label') || el.getAttribute('placeholder') || [...el.classList].find((c) => c.startsWith('lucide-')) || el.dataset.slot || '';
		out.push({ key: `${el.tagName.toLowerCase()} "${name.slice(0, 50).replace(/\s/g, '')}"`, box: [r.x + scrollX, r.y + scrollY, r.width, r.height].map((n) => Math.round(n)), style: Object.fromEntries(PROPS.map((p) => [p, s[p]])) });
	}
	return { out, height: document.documentElement.scrollHeight };
};
const lines = (a, b) => {
	const m = a.length, n = b.length;
	const t = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
	for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
	const pairs = [], gone = [], extra = [];
	let i = 0, j = 0;
	while (i < m && j < n) if (a[i] === b[j]) pairs.push([i++, j++]); else if (t[i + 1][j] >= t[i][j + 1]) gone.push(i++); else extra.push(j++);
	while (i < m) gone.push(i++);
	while (j < n) extra.push(j++);
	return { pairs, gone, extra };
};
/** The same without regard to order: the port's popups stand where their component is, the original's at the end of the body. */
const loose = (a, b) => {
	const left = new Map();
	b.forEach((key, j) => left.set(key, [...(left.get(key) ?? []), j]));
	const pairs = [], gone = [];
	a.forEach((key, i) => (left.get(key)?.length ? pairs.push([i, left.get(key).shift()]) : gone.push(i)));
	return { pairs, gone, extra: [...left.values()].flat().sort((x, y) => x - y) };
};
const some = (list, n = has('--full') ? 1e9 : 12) => [...list.slice(0, n), ...(list.length > n ? [`… ${list.length - n} more`] : [])];
const button = (name, n = 0) => async (p) => p.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }).nth(n).click();
const item = (name) => async (p) => p.getByRole('menuitem', { name }).first().click();
const combo = (text) => async (p) => p.getByRole('combobox').filter({ hasText: text }).first().click();
const type = (text) => async (p) => p.keyboard.type(text);
const hover = (sel) => async (p) => p.locator(sel).first().hover();
const css = (sel, n = 0) => async (p) => p.locator(sel).nth(n).click();
const OPEN = has('--phone')
	? [
			['/', 'the Create menu', button('Create')],
			['/', 'Create contact', button('Create'), item('Contact')],
			['/', 'Create note', button('Create'), item('Note')],
			['/', 'Create task', button('Create'), item('Task')],
			['/', 'search', button(/^Search/)],
			['/contacts', 'the filter sheet', button(/filter/i)],
			['/contacts/17/show', 'edit', button('Edit')],
			['/contacts/17/show', 'edit, its menu', button('Edit'), button('Open menu')],
			['/contacts/17/show?tab=details', 'add tag', button('Add tag')],
			['/contacts/338/show?tab=details', 'edit a tag', async (p) => p.getByRole('tabpanel').getByText('musician', { exact: true }).click()],
			['/contacts/17/notes/373', 'edit the note', button(/Edit/)],
			['/tasks', 'task actions', button('task actions')],
			['/tasks', 'edit a task', button('task actions'), item('Edit')],
			['/settings', 'first name', async (p) => p.getByText('First name', { exact: true }).click()],
			['/settings', 'language', combo('English')],
			['/settings', 'picture', button('Change')],
		]
	: [
			['/', 'theme', button('Toggle theme')],
			['/', 'the user menu', async (p) => p.locator('header button[aria-haspopup="menu"]').last().click()],
			['/', 'search', button(/^Search/)],
			['/', 'search for "an"', button(/^Search/), type('an')],
			['/', 'create task', button('Create task')],
			['/', 'create task, its contact', button('Create task'), combo('Search')],
			['/', 'create task, its type', button('Create task'), combo('None')],
			['/', 'task actions', button('task actions')],
			['/', 'edit a task', button('task actions'), item('Edit')],
			['/contacts', 'sort', button(/^Sort by/)],
			['/contacts', 'rows per page', css('main [data-slot="select-trigger"]')],
			['/contacts', 'one ticked', css('main [role="checkbox"]')],
			['/contacts', 'tag the ticked', css('main [role="checkbox"]'), button('Tag')],
			['/contacts', 'tag the ticked, a new one', css('main [role="checkbox"]'), button('Tag'), button('Create new tag')],
			['/contacts/17/show', 'status', async (p) => p.locator('h3').filter({ hasText: /^Status$/ }).locator('xpath=..').getByRole('combobox').click()],
			['/contacts/17/show', 'add tag', button('Add tag')],
			['/contacts/17/show', 'a new tag', button('Add tag'), item('Create new tag')],
			['/contacts/17/show', 'add task', button('Add task')],
			['/contacts/17/show', 'note options', button('Show options')],
			['/contacts/17/show', 'a note pointed at', async (p) => p.getByText('You added a note').first().hover()],
			['/contacts/338/show', 'edit a tag', async (p) => p.locator('.rounded-md, [data-tag]').filter({ hasText: /^musician$/ }).first().click()],
			['/contacts/17', 'its company', combo('Hane')],
			['/contacts/17', 'an email type', combo('Other')],
			['/contacts/17', 'picture', button('Change')],
			['/contacts/17', 'merge', button(/^Merge with/)],
			['/contacts/create', 'saved empty', button('Save')],
			['/companies', 'sort', button(/^Sort by/)],
			['/companies/52/show', 'the contacts tab', async (p) => p.getByRole('tab', { name: /contact/ }).click()],
			['/companies/52/show', 'the deals tab', async (p) => p.getByRole('tab', { name: /deal/ }).click()],
			['/companies/52', 'sector', combo('Materials')],
			['/companies/create', 'saved empty', button(/Create Company|Save/)],
			['/deals', 'add filter', button('Add filter')],
			['/deals', 'account manager', async (p) => p.locator('form button').filter({ hasText: 'Account manager' }).first().click()],
			['/deals', 'archived deals', async (p) => p.getByText(/archived/i).last().click()],
			['/deals/create', 'saved empty', button('Save')],
			['/deals/1', 'stage', combo('Won')],
			['/sales/create', 'saved empty', button('Save')],
			['/settings', 'currency', combo('USD')],
			['/settings', 'edit a tag', async (p) => p.locator('#tags').getByRole('button', { name: 'Edit' }).first().click()],
			['/profile', 'edit', button('Edit')],
			['/profile', 'picture', button('Change')],
		];
const runs = has('--open') ? OPEN.filter(([route]) => !given.length || given.includes(route)) : (given.length ? given : ROUTES).map((route) => [route, '']);
for (const [route, what, ...steps] of runs) {
	const got = {};
	for (const [side, origin] of SIDES) {
		const page = pages[side];
		await page.goto(origin + route);
		if (side === 'old' || what) await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('RaStoreCRM.contacts.')).forEach((k) => localStorage.removeItem(k)));
		if (side === 'old' || what) await page.reload();
		await page.waitForLoadState('networkidle');
		await page.waitForTimeout(700);
		try {
			for (const step of steps) {
				page.setDefaultTimeout(4000);
				await step(page);
				await page.waitForTimeout(900);
			}
		} catch (error) {
			console.log(`\n== ${route} ${what}: could not be opened on the ${side === 'old' ? 'original' : 'port'}: ${error.message.split('\n')[0]}`);
		}
		got[side] = { ...(await page.evaluate(read)), focus: await page.evaluate(() => { const a = document.activeElement; return `${a?.tagName.toLowerCase()} ${(a?.getAttribute('aria-label') || a?.getAttribute('placeholder') || a?.getAttribute('name') || a?.textContent || '').trim().slice(0, 30)}`; }), tree: (await page.locator('body').ariaSnapshot()).split('\n').map((l) => l.replace('/url: "#', '/url: "').replace(/\/url: "(.*)"$/, '/url: $1').replace('/url: #/', '/url: /')) };
	}
	const { old, new: neu } = got;
	const match = what ? loose : lines;
	const trim = (l) => (what ? l.trim() : l);
	const tree = match(old.tree.map(trim), neu.tree.map(trim));
	const el = match(old.out.map((e) => e.key), neu.out.map((e) => e.key));
	const boxes = [], styles = new Map();
	for (const [i, j] of el.pairs) {
		const a = old.out[i], b = neu.out[j];
		if (a.box.some((v, k) => Math.abs(v - b.box[k]) > 1)) boxes.push(`${a.key}: ${a.box} → ${b.box}`);
		for (const [p, v] of Object.entries(a.style)) if (v !== b.style[p]) { const k = `${p}: ${v} → ${b.style[p]}`; styles.set(k, [...(styles.get(k) ?? []), a.key]); }
	}
	console.log(`\n== ${route}${what && ` ${what}`}  ${what && old.focus !== neu.focus ? `focus ${old.focus} → ${neu.focus}; ` : ''}height ${old.height} → ${neu.height}; ${el.pairs.length} elements paired; tree -${tree.gone.length} +${tree.extra.length}; places ${boxes.length}; styles ${styles.size}`);
	for (const l of some(tree.gone.map((i) => `  tree - ${old.tree[i].trim()}`))) console.log(l);
	for (const l of some(tree.extra.map((j) => `  tree + ${neu.tree[j].trim()}`))) console.log(l);
	for (const l of some(el.gone.map((i) => `  only on the original: ${old.out[i].key} at ${old.out[i].box}`))) console.log(l);
	for (const l of some(el.extra.map((j) => `  only on the port: ${neu.out[j].key} at ${neu.out[j].box}`))) console.log(l);
	for (const l of some(boxes, has('--full') ? 1e9 : 6)) console.log(`  place ${l}`);
	for (const l of some([...styles].map(([k, v]) => `${k}  (${v.length}: ${[...new Set(v)].slice(0, 3).join(', ')})`))) console.log(`  style ${l}`);
}
await browser.close();
