// The message of a saved form is there before the write has been answered. What must hold then: a write that fails takes it
// back, says so and leaves the visitor on the form; Undo pressed at once still ends with what was there before. The port
// only, really saved.   node deploy/atomic-crm/tools/save-edits.mjs [http://127.0.0.1:47360]
import { launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const browser = await launch();
let failed = 0;
const say = (ok, what, more = '') => (ok || failed++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || !more ? '' : `: ${more}`}`));
const CASES = [
	['a company', '/companies/52', 'companies', 'Website', 'https://changed.example', 'website', 52],
	['a contact', '/contacts/17', 'contacts', 'Title', 'Changed', 'title', 17],
];
for (const [what, route, resource, label, value, field, id] of CASES) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
	await context.request.post(`${origin}/api/auth/login`, { data: { email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' } });
	const stored = async () => (await (await context.request.get(`${origin}/api/rest/${resource}?id=eq.${id}`)).json())[0][field];
	const page = await context.newPage();
	const toasts = () => page.locator('[data-sonner-toast]').allInnerTexts();
	const before = await stored();
	const fill = async () => { await page.goto(origin + route); await page.waitForTimeout(700); await page.getByLabel(label).first().fill(value); };

	await fill();
	await page.route(`**/api/rest/${resource}?id=eq.${id}`, async (r) => { if (r.request().method() !== 'PATCH') return r.continue(); await new Promise((ok) => setTimeout(ok, 400)); await r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"The disk is full"}' }); });
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await page.waitForTimeout(150);
	say((await toasts()).some((x) => /updated/.test(x)), `${what}: the message is there with the press`, String(await toasts()));
	await page.waitForTimeout(1200);
	const after = await toasts();
	say(!after.some((x) => /updated/.test(x)) && after.length === 1, `${what}: a write that failed takes it back and says so`, JSON.stringify(after));
	say(new URL(page.url()).pathname === route && (await page.getByLabel(label).first().inputValue()) === value, `${what}: the form is still there with what was typed`, page.url());
	say((await stored()) === before, `${what}: nothing was stored`);
	await page.unroute(`**/api/rest/${resource}?id=eq.${id}`);

	await fill();
	await page.route(`**/api/rest/${resource}?id=eq.${id}`, async (r) => { if (r.request().method() === 'PATCH') await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await page.getByRole('button', { name: 'Undo' }).click({ timeout: 1300 });
	await page.waitForTimeout(3600);
	say((await stored()) === before, `${what}: Undo before the write was answered`, `${await stored()}, not ${before}`);
	await page.unroute(`**/api/rest/${resource}?id=eq.${id}`);

	await fill();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await page.waitForTimeout(1200);
	say((await stored()) === value && new URL(page.url()).pathname === `${route}/show`, `${what}: saved, and its page shown`, `${await stored()} ${page.url()}`);
	say((await page.locator('main').innerText()).includes(value.replace('https://', '')), `${what}: its page has the change`);
	await page.getByRole('button', { name: 'Undo' }).click();
	await page.waitForTimeout(1200);
	say((await stored()) === before, `${what}: Undo on the next page`, `${await stored()}, not ${before}`);
	await context.close();
}
console.log(failed ? `${failed} failed` : 'all as it must be');
await browser.close();
process.exit(failed ? 1 : 0);
