// The settings' lists on both sides: Move up, Move down, Remove and Add, by mouse and by keyboard. Compares the order, the focus, the words
// shown over a button and what is disabled after each. Nothing is saved.   node deploy/atomic-crm/tools/row-moves.mjs
import { launch } from './browser.mjs';
const b = await launch(); const NEW = process.env.NEW ?? 'http://127.0.0.1:47360'; const out = {};
for (const [side, origin] of [['old', 'http://localhost:47351/#'], ['new', NEW]]) {
	const page = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill('janedoe@atomic.dev'); await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click(); await page.waitForURL((u) => !/login/.test(u.href));
	const see = () => page.evaluate(() => {
		const list = document.querySelector('button[aria-label="Move down"]').closest('ul'); const rows = [...list.children].filter((r) => r.checkVisibility());
		const a = document.activeElement; const row = rows.findIndex((r) => r.contains(a)); const tip = document.querySelector('[data-slot="tooltip-content"]:not([data-closed])');
		return `${rows.map((r) => r.querySelector('input[data-slot]').value.slice(0, 5)).join(',')} | focus ${a === document.body ? 'body' : `row ${row} ${a.getAttribute('aria-label') ?? a.tagName}`} | tip ${tip ? tip.querySelector('p') ? 'p ' + tip.innerText : tip.innerText : '-'} | disabled ${rows.map((r) => [...r.querySelectorAll('button')].map((x) => (x.disabled ? 1 : 0) + (x.hasAttribute('data-disabled') ? 'd' : '')).join('')).join(' ')}`;
	});
	const row = (n) => page.locator('ul:has(button[aria-label="Move down"])').first().locator('li').nth(n);
	const note = async (what) => { await page.waitForTimeout(500); (out[what] ??= {})[side] = await see(); };
	const steps = [['start', async () => {}], ['click down 0', () => row(0).getByRole('button', { name: 'Move down' }).click()], ['click up 2', () => row(2).getByRole('button', { name: 'Move up' }).click()], ['click remove 1', () => row(1).locator('.button-remove').click()], ['pointer away', () => page.mouse.move(5, 500)],
		['Enter down 0', async () => { await row(0).getByRole('button', { name: 'Move down' }).focus(); await page.keyboard.press('Enter'); }], ['Enter up 2', async () => { await row(2).getByRole('button', { name: 'Move up' }).focus(); await page.keyboard.press('Enter'); }], ['Enter again', () => page.keyboard.press('Enter')], ['Enter remove 1', async () => { await row(1).locator('.button-remove').focus(); await page.keyboard.press('Enter'); }], ['add', () => page.locator('.button-add-dealStages').click()], ['click down last-1', () => row(4).getByRole('button', { name: 'Move down' }).click().catch(() => {})]];
	await page.goto(`${origin}/settings`); await page.waitForTimeout(2000);
	for (const [name, run] of steps) { try { await run(); } catch (e) { (out[name] ??= {})[side] = String(e).slice(0, 100); continue; } await note(name); }
}
await b.close();
for (const [k, { old, new: n }] of Object.entries(out)) console.log(old === n ? `same ${k}: ${old}` : `DIFF ${k}\n  - ${old}\n  + ${n}`);
