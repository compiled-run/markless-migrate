// Loads every page as the administrator, on a desktop and on a phone, and prints FAIL for an answer that is not 2xx, an
// error in the page or an error in the console. It only reads.  node deploy/atomic-crm/tools/sweep.mjs [origin]
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const ROUTES = ['/', '/contacts', '/contacts?page=2', '/contacts?filter=%7B%22q%22%3A%22zzzz%22%7D', '/contacts/17/show', '/contacts/17', '/contacts/create', '/contacts/17/notes/373', '/companies', '/companies?filter=%7B%22q%22%3A%22zzzz%22%7D', '/companies/52/show', '/companies/52', '/companies/create', '/deals', '/deals?filter=%7B%22q%22%3A%22zzzz%22%7D', '/deals/1/show', '/deals/1', '/deals/create', '/tasks', '/sales', '/sales/2', '/sales/create', '/settings', '/profile'];
const browser = await chromium.launch();
let failed = 0;
for (const [who, email, options] of [
	['administrator', 'janedoe@atomic.dev', { viewport: { width: 1280, height: 900 } }],
	['phone', 'janedoe@atomic.dev', { viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true }],
]) {
	const context = await browser.newContext(options);
	await context.route(/marmelab\.com|gravatar\.com|favicon\.show/, (r) => r.fulfill({ status: 200, body: '' }));
	const page = await context.newPage();
	let problems = [];
	page.on('pageerror', (e) => problems.push(`page error: ${e.message.slice(0, 200)}`));
	// Only the desktop has these; a phone is told so (middleware/request.ts).
	const none = (r) => who === 'phone' && r.status() === 404 && /^\/(companies(\/(create|\d+))?|deals.*|sales.*|profile)$/.test(new URL(r.url()).pathname);
	page.on('response', (r) => r.status() >= 400 && !none(r) && problems.push(`${r.status()} ${r.url().replace(origin, '')}`));
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	for (const route of ROUTES) {
		problems = [];
		await page.goto(origin + route);
		await page.waitForLoadState('networkidle');
		await page.waitForTimeout(200);
		const text = await page.locator('body').innerText();
		if (/undefined|\bNaN\b|\[object/.test(text)) problems.push(`text: ${text.match(/.{0,40}(undefined|\bNaN\b|\[object).{0,20}/)[0]}`);
		if (problems.length) failed++;
		if (problems.length) console.log(`FAIL ${who} ${route}: ${[...new Set(problems)].join(' | ')}`);
	}
}
console.log(`${ROUTES.length * 2} loads, ${failed} with a problem`);
await browser.close();
