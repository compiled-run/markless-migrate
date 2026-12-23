// What a page change costs the server: how many requests the port makes for each, and that none asks for data the page
// came with. A page that wakes and asks for it again slows down every change after it where one process answers all
// (Workers), and on a fast machine nothing shows it but the count.   node deploy/atomic-crm/tools/asks.mjs [origin]
import { launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const browser = await launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await context.request.post(`${origin}/api/auth/login`, { data: { email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' } });
const page = await context.newPage();
let asked = [];
page.on('request', (r) => { const u = r.url().replace(origin, ''); if (/^\/(api|_markless\/fragment)/.test(u)) asked.push(u); });
let bad = 0;
let all = 0;
const step = async (what, act) => {
	asked = [];
	await act();
	await page.waitForTimeout(1800);
	// Not in the page: the rows a picker offers first (lib/first-rows.ts) and the deals the settings are checked against (lib/settings-form.ts).
	const ahead = /^\/api\/rest\/(?:(?:companies|contacts)_summary\?offset=0&limit=\d+&order=id\.desc|deals\?offset=0&limit=1000$)/;
	const data = asked.filter((u) => u.startsWith('/api') && !ahead.test(u));
	all += asked.length;
	if (data.length) bad++;
	console.log(`${data.length ? 'FAIL' : 'ok  '} ${what}: ${asked.length} asked${data.length ? `, ${data.length} for data it came with: ${data.map((d) => d.split('?')[0]).join(' ')}` : ''}`);
};
const tab = (name) => page.locator('header').getByRole('link', { name, exact: true }).first().click();
await step('the dashboard loads', () => page.goto(`${origin}/`));
for (const name of ['Contacts', 'Companies', 'Deals', 'Dashboard', 'Deals']) await step(name, () => tab(name));
await step('a deal opens', () => page.locator('[data-rfd-draggable-id]').nth(1).click());
await step('it closes', () => page.keyboard.press('Escape'));
await step('New Deal opens', () => page.getByRole('link', { name: 'New Deal' }).click());
await step('it closes', () => page.keyboard.press('Escape'));
for (const route of ['/contacts/17/show', '/companies/52/show', '/companies/52/show/contacts', '/settings', '/profile', '/sales', '/contacts/17', '/companies/52', '/deals/5']) await step(`${route} loads`, () => page.goto(origin + route));
console.log(`${all} requests; ${bad ? `${bad} steps ask again for what they have` : 'none asks again for what it has'}`);
await browser.close();
process.exit(bad ? 1 : 0);
