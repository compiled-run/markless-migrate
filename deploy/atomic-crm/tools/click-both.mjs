// Uses every control of a page once on both sides, each from a fresh start, then every control that this showed, and
// compares what appears and goes (as assistive technology reads it), the address and the focus. Writes are stopped in the
// browser on both sides, so nothing is changed. Quicker and coarser than the check: no pictures, motion or timing.
//   node deploy/atomic-crm/tools/click-both.mjs [--phone] [--member] [--one] [--only=<text>] [route...]
// OLD=<origin>/# for another original (local.sh old-without-left-out: http://localhost:47351/#). `--one`: no second step.
import { launch } from './browser.mjs';

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const only = args.find((a) => a.startsWith('--only='))?.slice(7);
const routes = args.filter((a) => a.startsWith('/'));
const PHONE = has('--phone');
if (!routes.length) routes.push(...(PHONE ? ['/', '/contacts', '/contacts/17/show', '/tasks', '/settings'] : ['/', '/contacts', '/contacts/446/show', '/contacts/17', '/companies', '/companies/52/show', '/deals', '/deals/1/show', '/deals/1', '/deals/create', '/sales', '/settings', '/profile']));
const SIDES = { old: process.env.OLD ?? 'http://localhost:47350/#', new: 'http://127.0.0.1:47360' };
const DEVICE = PHONE
	? { viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' }
	: { viewport: { width: 1280, height: 800 } };
/** Attachments are out of the port's scope: words of theirs the style sheet of old-without-left-out cannot hide. */
const LEFT_OUT = /attach files, or|\(change details\)/;
const browser = await launch();
const signedIn = {};
for (const [side, origin] of Object.entries(SIDES)) {
	const context = await browser.newContext(DEVICE);
	const page = await context.newPage();
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill(has('--member') ? 'anibal.corkery37@hotmail.com' : 'janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	await page.waitForTimeout(500);
	signedIn[side] = await context.storageState();
	await context.close();
}

/** The controls in view of a visitor, one of each kind: rows of a list count once. */
const controls = (page) =>
	page.evaluate(() => {
		const out = [];
		const count = new Map();
		const shapes = new Set();
		for (const el of document.querySelectorAll('a[href], button, [role="button"], [role="checkbox"], [role="switch"], [role="combobox"], [role="menuitem"], [role="menuitemcheckbox"], [role="tab"], [role="option"]')) {
			if (!el.getClientRects().length || el.closest('[aria-hidden="true"], [data-atomic-toaster]') || el.matches(':disabled, [aria-disabled="true"]')) continue;
			const role = el.getAttribute('role') ?? (el.matches('a') ? 'link' : 'button');
			const name = (el.getAttribute('aria-label') ?? el.innerText).replace(/\s+/g, ' ').trim();
			const key = `${role}|${name}`;
			const nth = count.get(key) ?? 0;
			count.set(key, nth + 1);
			const href = (el.getAttribute('href') ?? '').replace(/^#/, '').replace(/\?.*/, '').replace(/\d+/g, 'N');
			const shape = role === 'link' && /N/.test(href) ? `link ${href}` : ['option', 'checkbox'].includes(role) ? `${role} ${el.parentElement.className}` : el.hasAttribute('data-rfd-draggable-id') ? 'card' : `${key}|${nth > 1 ? 'more' : nth}`;
			if (shapes.has(shape) || el.target === '_blank') continue;
			shapes.add(shape);
			out.push({ role, name, nth });
		}
		return out;
	});
const locate = (page, { role, name, nth }) =>
	page.evaluateHandle(
		([role, name, nth]) =>
			[...document.querySelectorAll('a[href], button, [role]')].filter((el) => el.getClientRects().length && !el.closest('[aria-hidden="true"]') && (el.getAttribute('role') ?? (el.matches('a') ? 'link' : 'button')) === role && (el.getAttribute('aria-label') ?? el.innerText).replace(/\s+/g, ' ').trim() === name)[nth],
		[role, name, nth],
	);
const look = async (page) => ({
	tree: (await page.locator('body').ariaSnapshot()).split('\n').map((l) => l.trim().replace(/^- \/url: #?/, '- /url: ').replace(/http:\/\/[\w.:]+/g, '')).filter((l) => l && !/^- (navigation|main|banner|list|listitem|group|presentation|region.*):?$/.test(l) && !/^- \/url/.test(l) && !LEFT_OUT.test(l)),
	url: page.url().replace(/^http:\/\/[\w.:]+\/?#?/, '').replace(/^(?!\/)/, '/').replace(/\?$/, ''),
	focus: await page.evaluate(() => {
		const el = document.activeElement;
		return el === document.body ? 'body' : `${el.getAttribute('role') ?? el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.getAttribute('placeholder') ?? (el.matches('[role="menu"], [role="dialog"], [role="listbox"]') ? '' : el.innerText)).replace(/\s+/g, ' ').trim().slice(0, 40)}"`;
	}),
});
const minus = (a, b) => {
	const left = [...b];
	return a.filter((x) => (left.includes(x) ? (left.splice(left.indexOf(x), 1), false) : true));
};
const settle = async (page) => {
	await page.waitForLoadState('networkidle').catch(() => {});
	// longer than the half second the original's filters wait before they act
	await page.waitForTimeout(700);
	await page.waitForLoadState('networkidle').catch(() => {});
	await page.waitForTimeout(150);
};

async function walk(side, route, path) {
	const context = await browser.newContext({ ...DEVICE, storageState: signedIn[side], timezoneId: 'UTC', acceptDownloads: true });
	const page = await context.newPage();
	page.setDefaultTimeout(6000);
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
	page.on('dialog', (d) => void d.dismiss());
	await page.route(/\/(rest|api\/rest|functions|storage|files)/, (r) => (['GET', 'HEAD', 'OPTIONS'].includes(r.request().method()) || /rpc/.test(r.request().url()) ? r.continue() : r.abort()));
	try {
		await page.goto(SIDES[side] + route);
		await settle(page);
		let before = await look(page);
		let was = await controls(page);
		for (const [i, control] of path.entries()) {
			const el = (await locate(page, control)).asElement();
			if (!el) return { missing: true };
			await (PHONE ? el.tap() : el.click()).catch((e) => errors.push(`cannot be clicked: ${e.message.split('\n')[0]}`));
			await settle(page);
			if (i < path.length - 1) {
				before = await look(page);
				was = await controls(page);
			}
		}
		const after = await look(page);
		const key = (c) => `${c.role}|${c.name}|${c.nth}`;
		const known = new Set(was.map(key));
		return { appears: minus(after.tree, before.tree), goes: minus(before.tree, after.tree), url: after.url, focus: after.focus, errors, next: path.length ? (await controls(page)).filter((c) => !known.has(key(c))) : was, left: after.url.split('?')[0] !== before.url.split('?')[0] };
	} finally {
		await context.close();
	}
}

let looked = 0;
let bad = 0;
const report = (route, path, old, neu) => {
	looked++;
	const lines = [];
	const pair = (what, a, b) => {
		const [x, y] = [minus(a, b), minus(b, a)];
		for (const l of x.slice(0, 6)) lines.push(`    ${what} only on the original: ${l.slice(0, 150)}`);
		for (const l of y.slice(0, 6)) lines.push(`    ${what} only on the port: ${l.slice(0, 150)}`);
		if (x.length + y.length > 12) lines.push(`    ${what}: ${x.length} and ${y.length} lines`);
	};
	if (neu.missing || old.missing) lines.push(`    not there on ${neu.missing ? 'the port' : 'the original'}`);
	else {
		pair('appears', old.appears, neu.appears);
		pair('goes', old.goes, neu.goes);
		if (old.url !== neu.url) lines.push(`    address ${old.url} | ${neu.url}`);
		if (old.focus !== neu.focus) lines.push(`    focus ${old.focus} | ${neu.focus}`);
		pair('error', old.errors, neu.errors);
	}
	if (!lines.length) return;
	bad++;
	console.log(`${route}: ${path.map((c) => `${c.role} "${c.name.slice(0, 40)}"${c.nth ? ` #${c.nth + 1}` : ''}`).join(' → ')}\n${lines.join('\n')}`);
};
async function pool(items, task) {
	const queue = [...items];
	await Promise.all(Array.from({ length: 5 }, async () => {
		for (let item; (item = queue.shift()); ) await task(item);
	}));
}
const both = (route, path) => Promise.all(['old', 'new'].map((side) => walk(side, route, path).catch((e) => ({ appears: [], goes: [], url: '', focus: '', errors: [`stopped: ${e.message.split('\n')[0].slice(0, 100)}`], next: [], left: true }))));
for (const route of routes) {
	const [old, neu] = await both(route, []);
	const name = (c) => `${c.role}|${c.name}|${c.nth}`;
	const there = new Set(old.next.map(name));
	for (const c of neu.next) if (!there.has(name(c))) console.log(`${route}: only on the port: ${c.role} "${c.name.slice(0, 60)}"`);
	const second = [];
	// Signing out would end the port's session for the rest.
	await pool(old.next.filter((c) => c.name !== 'Logout' && (!only || c.name.includes(only))), async (c) => {
		const [o, n] = await both(route, [c]);
		report(route, [c], o, n);
		if (!has('--one') && !o.left && !o.missing && !n.missing) for (const d of o.next) if (d.name !== 'Logout') second.push([c, d]);
	});
	await pool(second, async (path) => {
		const [o, n] = await both(route, path);
		report(route, path, o, n);
	});
}
console.log(`${looked} looked at, ${bad} differ`);
await browser.close();
