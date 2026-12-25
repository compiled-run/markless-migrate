// The signed-in user's page, both sides, step by step: when Save can be pressed (a change taken back is none), what goes at once
// with the row it was opened from, "Copy", and the focus coming back to a select's button while its list is open. Nothing is saved.
//   node deploy/atomic-crm/tools/my-profile.mjs [http://127.0.0.1:47360]
import { launch } from './browser.mjs';
import { HOSTS } from './pictures.mjs';

const origin = process.argv.slice(2).find((a) => a.startsWith('http')) ?? 'http://127.0.0.1:47360';
const SIDES = [['original', process.env.OLD ?? 'http://localhost:47350/#'], ['port', origin]];
const browser = await launch();
const said = {};
for (const [side, at] of SIDES) {
	const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] })).newPage();
	await page.route(HOSTS, (route) => route.abort());
	const say = (what, value) => ((said[what] ??= {})[side] = value);
	const button = (name) => page.getByRole('button', { name, exact: true });
	const rest = (ms = 500) => page.waitForTimeout(ms);
	const save = async (what) => {
		await rest();
		const el = button('Save');
		say(what, `Save ${(await el.isDisabled()) ? 'off' : 'on'}${(await el.getAttribute('data-disabled')) === null ? '' : ', marked'}`);
	};
	/** What is on show each time it changes, for `ms` after the act. */
	const frames = async (what, selector, act, ms = 600) => {
		await page.evaluate((s) => {
			const seen = (globalThis.seen = []);
			const look = () => {
				const now = [...document.querySelectorAll(s)].filter((el) => el.getClientRects().length).length;
				if (seen.at(-1)?.now !== now) seen.push({ now, at: performance.now() });
				if (seen === globalThis.seen) requestAnimationFrame(look);
			};
			look();
		}, selector);
		await page.evaluate(() => addEventListener('click', () => (globalThis.pressed = performance.now()), { capture: true, once: true }));
		await act();
		await rest(ms);
		const late = await page.evaluate(() => globalThis.seen.filter((s) => s.at > globalThis.pressed).map((s) => `${s.now} ${s.at - globalThis.pressed < 80 ? 'at once' : 'later'}`));
		say(what, late.join(', '));
	};
	await page.goto(`${at}/login`);
	await page.getByLabel('Email').fill('janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await button('Sign in').click();
	await page.waitForURL((url) => !/login/.test(url.href));
	await page.goto('about:blank');
	await page.goto(`${at}/profile`);
	await rest(2500);

	const same = await button('Edit').elementHandle();
	await button('Edit').click();
	await rest();
	say('Edit and Cancel are one button', String(await same.evaluate((el) => el.isConnected && el.textContent.trim() === 'Cancel')));
	await save('nothing changed');
	await page.getByLabel('First name').fill('Janet');
	await save('a name changed');
	await page.getByLabel('First name').fill('Jane');
	await save('and changed back');
	await button('Add').click();
	await save('a row added');
	const remove = page.locator('.button-remove').first();
	await remove.hover();
	await rest(900);
	await frames('its row removed, the words "Remove"', '[data-slot="tooltip-content"]', () => remove.click());
	await save('and removed');
	await button('Add').click();
	await rest();
	await page.locator('button:has(> svg.lucide-trash)').first().click();
	await rest();
	await frames('the list cleared, the dialog', '[data-slot="dialog-content"]', () => button('Confirm').click());
	await save('and cleared');

	await page.goto('about:blank');
	await page.goto(`${at}/profile`);
	await rest(2500);
	const copy = page.getByRole('button', { name: /functions\/v1\/mcp/ });
	const signs = () => copy.evaluate((el) => [...el.querySelectorAll('svg')].map((svg) => svg.classList[1]).join(', '));
	const before = await signs();
	await copy.click();
	await rest(300);
	const after = await signs();
	const text = await page.evaluate(() => navigator.clipboard.readText());
	await rest(1800);
	say('Copy', `${before}, then ${after}, then ${await signs()}; ${text}`);

	// A select's list lies over its button, but for one too near the window's edge ("Rows per page").
	for (const [what, path, find] of [
		['a select in a form', '/contacts/17/show', () => page.getByRole('combobox').filter({ visible: true }).first()],
		['"Rows per page"', '/contacts', () => page.locator('main [data-slot="select-trigger"]').last()],
	]) {
		await page.goto('about:blank');
		await page.goto(`${at}${path}`);
		await rest(2500);
		const select = find();
		await select.click();
		await rest();
		const open = () => select.getAttribute('aria-expanded');
		const was = await open();
		await select.evaluate((el) => el.focus());
		await rest();
		say(`${what}, its button given the focus while the list is open`, `${was}, then ${await open()}`);
	}
	await page.context().close();
}
await browser.close();
let apart = 0;
for (const [what, { original, port }] of Object.entries(said)) {
	const same = original === port;
	if (!same) apart++;
	console.log(`${same ? 'same ' : 'APART'} ${what}: ${same ? port : `original ${original} | port ${port}`}`);
}
console.log(`${apart} apart`);
process.exitCode = apart ? 1 : 0;
