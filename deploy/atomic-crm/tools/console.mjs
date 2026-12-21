// Opens a page signed in and prints its console messages, page errors and failed requests (debugging the port).
//   node deploy/atomic-crm/tools/console.mjs <url> [--as admin|member] [--wait ms]
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const url = args[0];
const as = args.includes('--as') ? args[args.indexOf('--as') + 1] : undefined;
const wait = args.includes('--wait') ? Number(args[args.indexOf('--wait') + 1]) : 3000;
const users = { admin: ['janedoe@atomic.dev', 'atomic-crm-demo'], member: ['anibal.corkery37@hotmail.com', 'atomic-crm-demo'] };
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await context.route(/marmelab\.com|gravatar\.com|favicon\.show/, (r) => r.abort());
const page = await context.newPage();
page.on('console', (m) => console.log(`console.${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => console.log(`pageerror: ${e.message}\n${e.stack}`));
page.on('requestfailed', (r) => console.log(`failed: ${r.url()} ${r.failure()?.errorText}`));
page.on('response', (r) => r.status() >= 400 && console.log(`http ${r.status()}: ${r.url()}`));
const origin = new URL(url).origin;
if (as) {
	const res = await context.request.post(`${origin}/api/auth/login`, { data: { email: users[as][0], password: users[as][1] } });
	console.log('login', res.status());
}
await page.goto(url);
await page.waitForTimeout(wait);
console.log('url', page.url());
console.log((await page.locator('body').innerText()).slice(0, 1500));
await browser.close();
