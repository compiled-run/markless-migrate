// Prints the outerHTML of the first element a selector matches on a page (signed in as admin unless --anon).
//   node deploy/atomic-crm/tools/outer.mjs <url> <selector> [--anon] [--mobile]
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium, devices } = require('playwright');
const [url, selector, ...rest] = process.argv.slice(2);
const browser = await chromium.launch();
const context = await browser.newContext(rest.includes('--mobile') ? devices['Pixel 5'] : { viewport: { width: 1280, height: 800 } });
await context.route(/marmelab\.com|gravatar\.com|favicon\.show/, (r) => r.abort());
const page = await context.newPage();
const origin = new URL(url).origin;
if (!rest.includes('--anon')) {
	const hash = new URL(url).hash.startsWith('#/');
	await page.goto(hash ? `${origin}/#/login` : `${origin}/login`);
	await page.getByLabel('Email').fill('janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
}
await page.goto(url);
await page.waitForLoadState('networkidle');
await page.waitForTimeout(1500);
console.log(await page.locator(selector).first().evaluate((el) => el.outerHTML));
await browser.close();
