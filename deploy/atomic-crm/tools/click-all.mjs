// Clicks every button, link-like control, checkbox, switch, combobox and menu trigger of the port's pages, one at a time
// from a fresh load, and prints DEAD for one whose click sends no request, changes nothing, moves no focus into a popup
// and opens nothing. It writes for real: run it on a copy of the seed.
//   node deploy/atomic-crm/tools/click-all.mjs <origin> [--phone] [--dialog] [route...]
// `--dialog` keeps to the controls inside the page's open dialog, those that end the record (Delete, Archive) last.
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
const args = process.argv.slice(2);
const phone = args.includes('--phone');
const inDialog = args.includes('--dialog');
const [origin, ...given] = args.filter((a) => !a.startsWith('--'));
const ROUTES = phone
	? ['/', '/contacts', '/contacts/17/show', '/contacts/17/show?tab=details', '/contacts/17/show?tab=tasks', '/contacts/17/notes/373', '/companies/52/show', '/tasks', '/settings']
	: ['/', '/contacts', '/contacts/17/show', '/contacts/17', '/contacts/create', '/companies', '/companies/52/show', '/companies/52', '/companies/create', '/deals', '/deals/1/show', '/deals/1', '/deals/create', '/sales', '/sales/2', '/sales/create', '/settings', '/profile'];
const ENDS = /delete|archive/i;
const ALL = 'button, [role="checkbox"], [role="switch"], [role="combobox"], [role="tab"], [role="menuitem"], [role="button"], a[href="#"]';
const CONTROLS = inDialog ? ALL.split(', ').map((c) => `[role="dialog"][data-slot="dialog-content"] ${c}`).join(', ') : ALL;

const browser = await chromium.launch();
const context = await browser.newContext(phone ? { viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 }, acceptDownloads: true });
await context.route(/marmelab\.com|gravatar\.com|favicon\.show/, (r) => r.abort());
const page = await context.newPage();
page.setDefaultTimeout(4000);
page.on('dialog', (d) => d.accept());
const errors = new Set();
page.on('pageerror', (e) => errors.add(`${page.url().replace(origin, '')} ${e.message.slice(0, 160)}`));
const signIn = async () => {
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill('janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
};
await signIn();
const open = async (route) => {
	await page.goto(origin + route);
	if (/login/.test(page.url())) {
		await signIn();
		await page.goto(origin + route);
	}
	await page.waitForLoadState('networkidle');
};
let clicked = 0;
for (const route of given.length ? given : ROUTES) {
	await open(route);
	const names = await page.locator(CONTROLS).evaluateAll((els) => els.map((e) => ({ shown: e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden', off: e.disabled || e.getAttribute('aria-disabled') === 'true', name: `${e.getAttribute('role') ?? e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') ?? e.textContent).replace(/\s+/g, ' ').trim().slice(0, 40)}"` })));
	const done = new Map();
	const order = [...names.entries()].sort(([, a], [, b]) => (inDialog ? Number(ENDS.test(a.name)) - Number(ENDS.test(b.name)) : 0));
	for (const [i, control] of order) {
		// Alike ones (a list's rows) answer alike: three of a name are enough.
		const times = done.get(control.name) ?? 0;
		if (!control.shown || control.off || times >= 3) continue;
		done.set(control.name, times + 1);
		await open(route);
		const target = page.locator(CONTROLS).nth(i);
		const did = new Set();
		const request = () => did.add('request');
		const download = () => did.add('download');
		const chooser = () => did.add('file chooser');
		page.on('request', request);
		page.on('download', download);
		page.on('filechooser', chooser);
		await page.evaluate(() => {
			window.__changes = 0;
			new MutationObserver((m) => (window.__changes += m.length)).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
		});
		const url = page.url();
		const scroll = await page.evaluate(() => scrollY);
		await target.click().catch((e) => did.add(`could not click: ${e.message.split('\n').find((l) => /intercepts|not visible|outside/.test(l))?.trim().slice(0, 140) ?? e.message.split('\n')[0]}`));
		await page.waitForTimeout(500);
		if (page.url() !== url) did.add('address');
		if (await page.evaluate(() => window.__changes ?? 1).catch(() => 1)) did.add('page');
		if ((await page.evaluate(() => scrollY).catch(() => scroll)) !== scroll) did.add('scroll');
		page.off('request', request);
		page.off('download', download);
		page.off('filechooser', chooser);
		clicked++;
		const failed = [...did].find((d) => d.startsWith('could not'));
		if (!did.size || failed) console.log(`${failed ? 'BLOCKED' : 'DEAD'}\t${route}\t${control.name}\t${failed ?? ''}`);
	}
}
console.log(`${clicked} clicked; page errors: ${errors.size}`);
for (const e of errors) console.log(`  ${e}`);
await browser.close();
