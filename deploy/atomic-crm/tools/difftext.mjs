// The visible text of a route on the original and on the port, signed in, diffed line by line (a quick look before
// a real check):  node deploy/atomic-crm/tools/difftext.mjs <route> [--as admin|member] [--mobile]
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium, devices } = require('playwright');
const args = process.argv.slice(2);
const route = args[0];
const as = args.includes('--as') ? args[args.indexOf('--as') + 1] : 'admin';
const mobile = args.includes('--mobile');
const users = { admin: ['janedoe@atomic.dev', 'atomic-crm-demo'], member: ['anibal.corkery37@hotmail.com', 'atomic-crm-demo'] };
const browser = await chromium.launch();
async function text(origin, hash) {
	const context = await browser.newContext(mobile ? devices['Pixel 5'] : { viewport: { width: 1280, height: 800 } });
	await context.route(/marmelab\.com|gravatar\.com|favicon\.show/, (r) => r.abort());
	const page = await context.newPage();
	await page.goto(hash ? `${origin}/#/login` : `${origin}/login`);
	await page.getByLabel('Email').fill(users[as][0]);
	await page.getByLabel('Password').fill(users[as][1]);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	await page.goto(hash ? `${origin}/#${route}` : `${origin}${route}`);
	await page.waitForLoadState('networkidle');
	await page.waitForTimeout(1500);
	const t = await page.locator('body').innerText();
	await context.close();
	return t;
}
writeFileSync('/tmp/acrm-old.txt', await text('http://localhost:47350', true));
writeFileSync('/tmp/acrm-new.txt', await text('http://localhost:47360', false));
await browser.close();
try {
	execFileSync('diff', ['/tmp/acrm-old.txt', '/tmp/acrm-new.txt'], { stdio: 'inherit' });
	console.log('SAME TEXT');
} catch {}
