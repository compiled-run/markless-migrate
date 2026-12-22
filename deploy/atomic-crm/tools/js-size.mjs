// The JavaScript each desktop page runs and fetches (with what it fetches ahead for its links), uncompressed, 1.5 s after
// its load, on the original and the port. Counted any earlier it depends on how far the fetching ahead has come.
//   node deploy/atomic-crm/tools/js-size.mjs [name=origin ...]   (default old=http://localhost:47350/# new=http://127.0.0.1:47360)
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
const sides = process.argv.length > 2 ? process.argv.slice(2).map((a) => [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]) : [['old', 'http://localhost:47350/#'], ['new', 'http://127.0.0.1:47360']];
const PAGES = ['/', '/contacts', '/contacts/17/show', '/companies', '/companies/52/show', '/deals', '/settings', '/profile', '/sales'];
const browser = await chromium.launch();
const out = {};
for (const [name, origin] of sides) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
	const login = await context.newPage();
	await login.goto(`${origin}/login`);
	await login.getByLabel('Email').fill('janedoe@atomic.dev');
	await login.getByLabel('Password').fill('atomic-crm-demo');
	await login.getByRole('button', { name: 'Sign in' }).click();
	await login.waitForURL((u) => !/login/.test(u.href));
	for (const path of PAGES) {
		const page = await context.newPage();
		await page.coverage.startJSCoverage({ resetOnNavigation: false });
		const bodies = [];
		page.on('response', (r) => /\.js(\?|$)/.test(r.url()) && bodies.push(r.body().then((b) => b.length, () => 0)));
		await page.goto(origin + path);
		await page.waitForTimeout(1500);
		const run = (await page.coverage.stopJSCoverage()).filter((c) => /\.js(\?|$)/.test(c.url)).reduce((sum, c) => sum + (c.source?.length ?? 0), 0);
		const fetched = (await Promise.all(bodies)).reduce((a, b) => a + b, 0);
		(out[path] ??= []).push(`${name}: ${Math.round(run / 1000)} KB run, ${Math.round(fetched / 1000)} KB fetched`);
		await page.close();
	}
}
for (const path of PAGES) console.log(path.padEnd(20), out[path].join('   '));
await browser.close();
