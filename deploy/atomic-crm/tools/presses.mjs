// Pressed again before it has answered (every 80 ms), both sides: what is open and has the focus when all is still.
//   node deploy/atomic-crm/tools/presses.mjs [http://127.0.0.1:47360] [--only=text] [--show]
import { devices, launch } from './browser.mjs';

const origin = process.argv.slice(2).find((a) => a.startsWith('http')) ?? 'http://127.0.0.1:47360';
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? '';
const show = process.argv.includes('--show');
const SIDES = [['original', process.env.OLD ?? 'http://localhost:47350/#'], ['port', origin]];
const OPEN = '[data-slot="dropdown-menu-content"], [data-slot="select-content"], [data-slot="popover-content"], [data-slot="dialog-content"], [data-slot="drawer-popup"], [data-slot="sheet-content"]';
const named = (role, name) => (page) => page.getByRole(role, { name }).first();
const CONTACT = '/contacts/17/show';
const NOTE = '/contacts/319/notes/189';
// what, where, the control, how often, on a phone, then a key, what is opened first
const CASES = [
	['the user menu', '/', (page) => page.locator('header button').last(), [2, 3, 4, 5]],
	['a task menu', '/', named('button', 'task actions'), [2, 3, 4, 5]],
	['Add tag', CONTACT, named('button', 'Add tag'), [2, 3, 5]],
	['the status list', CONTACT, (page) => page.locator('main [role=combobox]').filter({ visible: true }).first(), [2, 5]],
	['Create task', '/', named('button', 'Create task'), [2]],
	['the sort menu', '/contacts', named('button', /Sort by/), [2, 5]],
	['phone: Search', '/', named('button', 'Search'), [2], true],
	['phone: Edit', CONTACT, named('button', 'Edit'), [2], true],
	['phone: Edit, then Escape', CONTACT, named('button', 'Edit'), [1], true, 'Escape'],
	['phone: Edit note', NOTE, named('button', 'Edit note'), [2], true],
	['phone: a task menu', '/tasks', named('button', 'task actions'), [2, 5], true],
	// Beside a dialog, where a deal's card lies under it: the second press is still the dialog's.
	['beside New Deal, over a card', '/deals', (page) => page.locator('[data-rfd-draggable-id]').first(), [1, 2], false, undefined, named('link', 'New Deal')],
	['beside a deal, over another', '/deals', (page) => page.locator('[data-rfd-draggable-id]').first(), [1, 2], false, undefined, (page) => page.locator('[data-rfd-draggable-id]').nth(3)],
];
const browser = await launch();
const states = {};
const contextFor = async (side, at, phone) => {
	const key = `${side}${phone ? ' phone' : ''}`;
	const options = phone ? { ...devices['iPhone 13'], defaultBrowserType: undefined } : { viewport: { width: 1280, height: 1000 } };
	if (!states[key]) {
		const context = await browser.newContext(options);
		const page = await context.newPage();
		await page.goto(`${at}/login`);
		await page.locator('input[name=email]').fill('janedoe@atomic.dev');
		await page.locator('input[name=password]').fill('atomic-crm-demo');
		await page.waitForTimeout(400);
		await page.getByRole('button', { name: 'Sign in' }).click();
		await page.waitForURL((u) => !/login/.test(u.href));
		states[key] = await context.storageState();
		await context.close();
	}
	return browser.newContext({ ...options, storageState: states[key] });
};
const end = (page) =>
	page.evaluate((sel) => {
		const open = [...document.querySelectorAll(sel)].filter((el) => el.getClientRects().length && !el.closest('[data-closed]')).map((el) => el.dataset.slot);
		const a = document.activeElement;
		const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || '').trim().slice(0, 12);
		return `${open.join('+') || 'nothing'} open, focus on ${a && a !== document.body ? `${a.dataset.slot ?? a.localName}${name(a).length > 2 ? ` "${name(a)}"` : ''}` : 'nothing'}`;
	}, OPEN);
let apart = 0;
for (const [what, route, control, times, phone = false, key, first] of CASES) {
	for (const n of times) {
		const label = `${what} ${key ? '' : `${n}x`}`.trim();
		if (!label.includes(only)) continue;
		const ends = [];
		for (const [side, at] of SIDES) {
			const context = await contextFor(side, at, phone);
			// Nothing is written on either side.
			await context.route('**/*', (route) => (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) || /auth|token|rpc/.test(route.request().url()) ? route.continue() : route.abort()));
			const page = await context.newPage();
			await page.goto(at + route);
			const target = control(page);
			await target.waitFor({ timeout: 10_000 });
			await page.waitForTimeout(1500);
			const box = await target.boundingBox();
			if (first) {
				await first(page).click();
				await page.waitForTimeout(800);
			}
			const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
			for (let i = 0; i < n; i++) {
				if (i) await page.waitForTimeout(80);
				if (phone) await page.touchscreen.tap(x, y);
				else await page.mouse.click(x, y);
			}
			if (key) {
				await page.waitForTimeout(80);
				await page.keyboard.press(key);
			}
			await page.waitForTimeout(1500);
			ends.push(await end(page));
			await context.close();
		}
		const same = ends[0] === ends[1];
		if (!same) apart++;
		if (!same || show) console.log(`${same ? 'same ' : 'APART'} ${label}\n      original: ${ends[0]}\n      port:     ${ends[1]}`);
		else console.log(`same  ${label}`);
	}
}
console.log(`${apart} apart`);
await browser.close();
process.exitCode = apart ? 1 : 0;
