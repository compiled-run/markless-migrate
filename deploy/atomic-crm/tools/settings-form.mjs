// The settings' form, both sides: what "Reset to Defaults" gives back, the pipeline's buttons as the stages are edited, the currency's
// list by keys, a tag's dialog; what the tooltips say after a press, there and on the users' sort heads; and the pages a member asks
// for in a narrow window whose browser has not said yet how wide it is. Nothing is saved.
//   node deploy/atomic-crm/tools/settings-form.mjs [http://127.0.0.1:47360]
import { launch } from './browser.mjs';

const origin = process.argv.slice(2).find((a) => a.startsWith('http')) ?? 'http://127.0.0.1:47360';
const SIDES = [['original', process.env.OLD ?? 'http://localhost:47350/#'], ['port', origin]];
const MEMBER = 'anibal.corkery37@hotmail.com';
const b = await launch();
async function signIn(at, email = 'janedoe@atomic.dev') {
	const context = await b.newContext({ viewport: { width: 1280, height: 800 } });
	const p = await context.newPage();
	p.setDefaultTimeout(15_000);
	await p.goto(`${at}/login`);
	await p.getByLabel('Email').fill(email);
	await p.getByLabel('Password').fill('atomic-crm-demo');
	await p.getByRole('button', { name: 'Sign in' }).click();
	await p.waitForURL((u) => !/login/.test(u.href));
	await p.waitForTimeout(800);
	return p;
}
const list = (p, name) => p.locator(`#${name} ul li input[type=text], #${name} ul li input:not([type])`).evaluateAll((all) => all.map((i) => i.value).join('|'));
const pipe = (p) => p.locator('#deals .flex-wrap button').evaluateAll((all) => all.map((x) => (x.className.includes('bg-primary') ? '*' : '') + x.textContent).join('|'));
const tip = (p) => p.evaluate(() => [...document.querySelectorAll('[data-slot="tooltip-content"]')].filter((x) => !x.hasAttribute('data-closed')).map((x) => x.textContent).join('+') || '-');
const watch = async (p, waits = [50, 250, 700]) => { const out = []; for (const w of waits) { await p.waitForTimeout(w); out.push(await tip(p)); } return out.join(' '); };
/** In a narrow window, asked for by a browser that last had a wide one, and by one that has said nothing. */
const narrow = async (p, at) => {
	const out = [];
	for (const path of ['/settings', '/sales']) for (const said of [true, false]) {
		if (!said) await p.context().clearCookies({ name: 'atomic_mobile' });
		await p.setViewportSize({ width: said ? 1280 : 390, height: 844 });
		await p.goto('about:blank');
		if (said) await p.goto(`${at}/`), await p.waitForTimeout(500), await p.goto('about:blank');
		await p.setViewportSize({ width: 390, height: 844 });
		await p.goto(at + path);
		await p.waitForTimeout(1500);
		out.push(`${path} ${(await p.locator('body').innerText()).replace(/\s+/g, ' ').trim().slice(0, 160)}`);
	}
	return out;
};
const ON_SETTINGS = {
	'a sector away, then Reset to Defaults': async (p) => { const out = [await list(p, 'companies')]; await p.locator('#companies li button').first().click(); await p.waitForTimeout(200); out.push(await list(p, 'companies')); await p.getByRole('button', { name: 'Reset to Defaults' }).click(); await p.waitForTimeout(300); out.push(await list(p, 'companies')); return out; },
	"stages moved, renamed, taken away and added, and the pipeline's buttons": async (p) => { const out = [await pipe(p)]; const li = p.locator('#deals ul').first().locator('li'); await li.nth(0).getByLabel('Move down').click(); await p.waitForTimeout(200); out.push(await pipe(p)); await li.nth(2).locator('input').first().fill('Typed'); await p.waitForTimeout(200); out.push(await pipe(p)); await li.nth(1).locator('button').last().click(); await p.waitForTimeout(200); out.push(await pipe(p)); await p.locator('#deals').getByLabel('Add').first().click(); await p.waitForTimeout(300); out.push(await pipe(p)); await p.keyboard.type('Newest'); await p.waitForTimeout(200); out.push(await pipe(p)); await p.locator('#deals .flex-wrap button').last().click(); await p.waitForTimeout(300); out.push(await pipe(p)); await p.getByRole('button', { name: 'Reset to Defaults' }).click(); await p.waitForTimeout(300); out.push(await pipe(p)); return out; },
	'a colour chosen, a note status away, then reset': async (p) => { const read = () => p.locator('#notes li').evaluateAll((all) => all.map((l) => [...l.querySelectorAll('input:not([type=hidden])')].map((i) => i.value).join(':')).join('|')); const out = [await read()]; await p.locator('#notes input[type=color]').first().fill('#112233'); await p.locator('#notes li button').nth(1).click(); await p.waitForTimeout(200); out.push(await read()); await p.getByRole('button', { name: 'Reset to Defaults' }).click(); await p.waitForTimeout(300); out.push(await read()); return out; },
	'the title typed, then reset': async (p) => { const t = p.getByLabel('App Title'); const out = [await t.inputValue()]; await t.fill('Other'); await p.getByRole('button', { name: 'Reset to Defaults' }).click(); await p.waitForTimeout(300); out.push(await t.inputValue()); await t.fill('Third'); await p.getByRole('button', { name: 'Reset to Defaults' }).click(); await p.waitForTimeout(300); out.push(await t.inputValue()); return out; },
	'a currency chosen, then reset': async (p) => { const c = p.locator('#deals [role=combobox]').first(); const out = [(await c.innerText()).trim()]; await c.click(); await p.waitForTimeout(400); await p.keyboard.type('EUR'); await p.waitForTimeout(300); await p.keyboard.press('Enter'); await p.waitForTimeout(400); out.push((await c.innerText()).trim()); await p.getByRole('button', { name: 'Reset to Defaults' }).click(); await p.waitForTimeout(300); out.push((await c.innerText()).trim()); return out; },
	'the currency list by keys': async (p) => { const c = p.locator('#deals [role=combobox]').first(); await c.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(500); const on = () => p.evaluate(() => { const s = document.querySelector('[cmdk-item][data-selected=true],[cmdk-item][aria-selected=true]'); return (s?.textContent ?? '-') + ' @' + (document.activeElement?.getAttribute('data-slot') ?? document.activeElement?.tagName) + ' stops ' + [...document.querySelectorAll('[role=dialog] [tabindex="0"], [data-base-ui-focus-guard]')].length; }); const out = [await on()]; for (const k of ['ArrowDown', 'ArrowDown', 'End', 'Home', 'ArrowUp', 'a', 'Backspace', 'Tab', 'Tab', 'Escape']) { await p.keyboard.press(k); await p.waitForTimeout(200); out.push(k + ': ' + await on()); } return out; },
	"a tag's dialog, opened and closed by Escape": async (p) => { const e = p.locator('#tags').getByRole('button', { name: 'Edit' }).first(); const f = () => p.evaluate(() => { const a = document.activeElement; const s = [...document.querySelectorAll('[role=dialog] button')].find((x) => x.textContent.trim() === 'Save'); return `${a.tagName}#${a.id} ${a.textContent.trim().slice(0, 12)} dialog ${!!document.querySelector('[role=dialog]')} save ${s && !s.disabled}`; }); const out = []; await e.click(); for (const w of [100, 400]) { await p.waitForTimeout(w); out.push(await f()); } await p.keyboard.press('Escape'); for (const w of [20, 400]) { await p.waitForTimeout(w); out.push(await f()); } return out; },
};
const ELSEWHERE = {
	'sort head by mouse': async (p, at) => { await p.goto(at + '/sales'); const h = p.locator('thead button', { hasText: 'Last name' }); await h.waitFor(); await p.waitForTimeout(1000); await h.hover(); const out = [await watch(p)]; await p.mouse.down(); await p.mouse.up(); out.push(await watch(p)); await p.mouse.down(); await p.mouse.up(); out.push(await watch(p)); await p.mouse.move(5, 5); await p.waitForTimeout(300); await h.hover(); out.push(await watch(p)); return out; },
	'sort head by keys': async (p, at) => { await p.goto(at + '/sales'); const h = p.locator('thead button', { hasText: 'Last name' }); await h.waitFor(); await p.waitForTimeout(1000); await p.locator('thead button', { hasText: 'First name' }).focus(); await p.keyboard.press('Tab'); const out = [await watch(p)]; await p.keyboard.press('Enter'); out.push(await watch(p)); return out; },
	'stage by mouse': async (p, at) => { const h = p.locator('#deals ul').first().getByLabel('Move down').first(); await h.waitFor(); await p.waitForTimeout(1000); await h.hover(); const out = [await watch(p)]; await p.mouse.down(); await p.mouse.up(); out.push(await watch(p)); return out; },
	'stage by keys': async (p, at) => { const h = p.locator('#deals ul').first().getByLabel('Move down').first(); await h.waitFor(); await p.waitForTimeout(1000); await h.focus(); const out = []; for (const k of ['Enter', 'Enter', 'Shift+Tab']) { await p.keyboard.press(k); out.push(k + ' ' + await watch(p) + ' on ' + await p.evaluate(() => document.activeElement.getAttribute('aria-label') + ' ' + [...document.querySelectorAll('#deals ul')][0].querySelectorAll('li').length + ' row ' + [...[...document.querySelectorAll('#deals ul')][0].children].findIndex((l) => l.contains(document.activeElement)))); } return out; },
	'section button': async (p, at) => { const h = p.getByRole('button', { name: 'Notes', exact: true }); await h.waitFor(); await p.waitForTimeout(1500); return [await p.evaluate(() => new Promise((done) => { const t = performance.now(); addEventListener('scroll', () => done(performance.now() - t < 60 ? 'answers within 60 ms' : `answers after ${Math.round(performance.now() - t)} ms`), { once: true, capture: true }); [...document.querySelectorAll('nav button')].find((x) => x.textContent === 'Notes').click(); }))]; },
};
let failed = 0;
for (const [what, act, email] of [...Object.entries(ON_SETTINGS), ...Object.entries(ELSEWHERE), ['a member in a narrow window', narrow, MEMBER]]) {
	const got = {};
	for (const [side, at] of SIDES) {
		const p = await signIn(at, email);
		try {
			if (what in ON_SETTINGS || /stage|section/.test(what)) {
				await p.goto(`${at}/settings`);
				await p.locator('#tags').getByRole('button', { name: 'Edit' }).first().waitFor();
				await p.waitForTimeout(1500);
			}
			got[side] = await act(p, at);
		} catch (error) {
			got[side] = [String(error.message).slice(0, 300)];
		}
		await p.context().close();
	}
	const apart = got.original.length === got.port.length ? got.original.flatMap((one, i) => (one === got.port[i] ? [] : [`\n  original ${one}\n  port     ${got.port[i]}`])) : [`\n  original ${got.original}\n  port     ${got.port}`];
	if (apart.length) failed++;
	console.log(`${apart.length ? 'APART' : 'same '} ${what}${apart.join('')}`);
}
console.log(`${failed} apart`);
await b.close();
process.exit(failed ? 1 : 0);
