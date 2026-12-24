// The options of every select and picker, their order and where the list stands, both sides: the original without what the port
// leaves out (local.sh old-without-left-out), as the choice of a language is one of these.
//   node deploy/atomic-crm/tools/list-options.mjs [http://127.0.0.1:47360]
import { devices, launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const SIDES = [process.env.OLD ?? 'http://localhost:47351/#', origin];
const browser = await launch();
const TRIGGERS = '[data-slot="select-trigger"], button[role="combobox"]';
const LISTS = '[data-slot="select-content"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"]';
let apart = 0;
const found = {};
for (const [side, at] of SIDES.entries())
	for (const phone of [false, true]) {
		const context = await browser.newContext(phone ? { ...devices['iPhone 13'], defaultBrowserType: undefined } : { viewport: { width: 1280, height: 900 } });
		const page = await context.newPage();
		await page.goto(`${at}/login`);
		await page.locator('input[name=email]').fill('janedoe@atomic.dev');
		await page.locator('input[name=password]').fill('atomic-crm-demo');
		await page.waitForTimeout(400);
		await page.getByRole('button', { name: 'Sign in' }).click();
		await page.waitForURL((u) => !/login/.test(u.href));
		const look = async (route) => {
			const triggers = page.locator(TRIGGERS).filter({ visible: true });
			for (let i = 0; i < (await triggers.count()); i++) {
				const trigger = triggers.nth(i);
				// One behind a dialog is not to be reached.
				if (!(await trigger.click({ timeout: 1000 }).then(() => true, () => false))) continue;
				await page.waitForTimeout(900);
				const list = await trigger.evaluate((el, sel) => {
					const open = [...document.querySelectorAll(sel)].filter((x) => x.checkVisibility()).at(-1);
					if (!open) return 'nothing opens';
					const [a, b] = [el.getBoundingClientRect(), open.getBoundingClientRect()];
					return `${[...open.querySelectorAll('[role="option"]')].filter((o) => o.checkVisibility()).map((o) => o.textContent.replace(/\s+/g, ' ').trim()).join(' / ')} at ${[b.x - a.x, b.y - a.y].map((n) => Math.round(n / 3) * 3).join()}`;
				}, LISTS);
				((found[`${phone ? 'phone ' : ''}${route} #${i + 1}`] ??= [])[side] = list);
				await page.keyboard.press('Escape');
				await page.waitForTimeout(300);
			}
		};
		for (const route of phone ? [] : ['/contacts', '/contacts/create', '/contacts/17', '/contacts/17/show', '/companies/create', '/companies/52', '/deals/create', '/deals/30', '/settings', '/profile']) {
			await page.goto(at + route);
			await page.waitForTimeout(1500);
			await look(route);
		}
		if (phone)
			for (const what of ['Contact', 'Note', 'Task']) {
				await page.goto('about:blank');
				await page.goto(`${at}/`);
				await page.waitForTimeout(2500);
				await page.getByRole('button', { name: 'Create', exact: true }).tap();
				await page.getByRole('menuitem', { name: what }).tap();
				await page.waitForTimeout(1000);
				await look(`Create ${what}`);
			}
		await context.close();
	}
for (const [name, [old, neu]] of Object.entries(found)) {
	if (old === neu) console.log(`same  ${name}`);
	else apart++, console.log(`APART ${name}\n      original: ${old}\n      port:     ${neu}`);
}
console.log(`${apart} apart`);
await browser.close();
process.exitCode = apart ? 1 : 0;
