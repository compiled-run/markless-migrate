// The Base UI menu and select ports on markup as convert renders it, driven through parts/index.ts in a real browser,
// against what @base-ui/react 1.6 (Menu, Select, the floating-ui hooks it ships, @base-ui/utils useScrollLock) does.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import ts from 'typescript';
import { registryModule } from '../src/convert/parts.ts';

const PARTS = join(import.meta.dirname, '..', 'parts');
// Placement is not under test: a popup goes to the page's corner, a submenu (placed on a side) beside its trigger.
const FLOATING_STUB = `export const computePosition = async (anchor, floating, o) => { window.asked = o.placement; if (!/^(right|left)/.test(o.placement)) return { x: 0, y: 0, placement: 'bottom', middlewareData: {} }; const r = anchor.getBoundingClientRect(); return { x: r.right, y: r.top, placement: o.placement, middlewareData: {} }; };
export const autoUpdate = () => () => {};
export const arrow = () => ({}), flip = () => ({}), hide = () => ({}), limitShift = () => ({}), offset = () => ({}), shift = () => ({}), size = () => ({});`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser.close());

async function open(body: string, ports: readonly string[], choices: Record<string, unknown> = {}, floating = FLOATING_STUB, touch = false): Promise<Page> {
	const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, ...(touch ? { hasTouch: true, isMobile: true } : {}) });
	const registry = registryModule(ports, '.');
	await page.route('http://parts.test/**', async (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path === '/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><head><script type="importmap">{"imports":{"@floating-ui/dom":"/floating.js"}}</script><style>*{box-sizing:border-box}body{margin:0;font:16px sans-serif}[hidden]{display:none!important}[role=menuitem],[role=option]{height:30px}</style></head><body>${body}<script type="module">import { behave, listen } from '/parts/registry.ts'; listen(); for (const type of ['click', 'keydown', 'pointerover', 'pointerout', 'pointerdown', 'focusin', 'focusout']) document.body.addEventListener(type, behave, true); window.ready = true;</script></body></html>` });
		if (path === '/floating.js') return route.fulfill({ contentType: 'text/javascript', body: floating });
		if (path === '/parts/choices.ts') return route.fulfill({ contentType: 'text/javascript', body: `export const CHOICES = ${JSON.stringify(choices)};` });
		const text = path === '/parts/registry.ts' ? registry : await readFile(join(PARTS, path.replace(/^\/parts\//, '')), 'utf8');
		return route.fulfill({ contentType: 'text/javascript', body: ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText });
	});
	await page.goto('http://parts.test/');
	await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
	return page;
}

const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => setTimeout(() => setTimeout(done))));
// Keys held as a person types them.
async function press(page: Page, key: string): Promise<void> {
	await page.keyboard.down(key);
	await page.waitForTimeout(60);
	await page.keyboard.up(key);
	await settled(page);
}
const state = (page: Page) =>
	page.evaluate(() => {
		const at = document.activeElement;
		const focus = !at || at === document.body ? 'body' : at.matches('[role="menu"], [role="listbox"]') ? 'popup' : (at.getAttribute('data-slot')?.endsWith('trigger') && !at.closest('[role="menu"]') ? `trigger:${at.textContent?.trim()}` : at.textContent?.trim() || at.tagName.toLowerCase());
		const highlighted = [...document.querySelectorAll('[data-highlighted]')].map((e) => e.textContent?.trim()).join('|') || '-';
		const trigger = document.querySelector('[data-slot$="-trigger"]')!;
		return `${trigger.getAttribute('aria-expanded')} focus=${focus} highlighted=${highlighted}`;
	});

// Base UI Menu as convert renders it: the portal keyed by the trigger's id holding the modal menu's inert backdrop, the
// positioner with its focus guard and the popup.
const menu = (items: readonly string[], disabled: readonly string[] = []) => `<main style="height:3000px;padding:100px"><button type="button" id="before">Before</button>
	<button type="button" id="dd" aria-haspopup="menu" aria-expanded="false" data-slot="dropdown-menu-trigger">Open</button><button type="button" id="after">After</button></main>
	<div data-base-ui-portal hidden data-mm-layer="dd"><div role="presentation" data-base-ui-inert style="position:fixed;inset:0;user-select:none"></div><div data-side="bottom" data-align="start" role="presentation" style="position:absolute;left:0;top:0" data-closed><span data-type="inside" aria-hidden="true" tabindex="0" data-base-ui-focus-guard style="position:fixed;width:1px;height:1px"></span><div tabindex="-1" role="menu" aria-labelledby="dd" data-slot="dropdown-menu-content" data-closed>${items.map((t) => `<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item"${disabled.includes(t) ? ' aria-disabled="true" data-disabled=""' : ''}>${t}</div>`).join('')}</div></div></div>`;

const FRUITS = ['Apple', 'Banana', 'Blueberry', 'Grapes', 'Pineapple'];
const select = `<main style="height:3000px;padding:200px"><button type="button" id="before">Before</button><button type="button" id="base" role="combobox" aria-expanded="false" aria-haspopup="listbox" data-slot="select-trigger"><span data-slot="select-value">Select a fruit</span></button><input id="base-ui-x-hidden-input" tabindex="-1" aria-hidden="true" value="" style="position:fixed;width:1px;height:1px;clip-path:inset(50%)"><button type="button" id="after">After</button></main>
	<div data-base-ui-portal hidden data-mm-layer="base"><div role="presentation" data-base-ui-inert style="position:fixed;inset:0"></div><div data-side="none" data-align="center" role="presentation" style="position:fixed" data-closed><div data-side="none" tabindex="-1" role="presentation" data-slot="select-content" data-closed><div role="listbox" style="position:relative">${FRUITS.map((f) => `<div role="option" aria-selected="false" tabindex="-1" data-slot="select-item"><div>${f}</div></div>`).join('')}</div></div></div></div>`;

test('a Base UI menu opens on the side and alignment its source asked for, not the side a flip at capture left on it', async () => {
	const page = await open(menu(FRUITS).replace('<div data-side="bottom" data-align="start" role="presentation"', '<div data-side="top" data-align="end" data-mm-side="bottom" data-mm-align="start" role="presentation"'), ['base-ui/menu']);
	await page.click('#dd');
	await settled(page);
	assert.equal(await page.evaluate(() => (window as unknown as { asked: string }).asked), 'bottom-start');
	await page.close();
});

test('a Base UI menu trigger names its popup in aria-controls while the popup is mounted, as MenuTrigger does', async () => {
	const page = await open(menu(FRUITS).replace('role="menu" aria-labelledby="dd"', 'role="menu" id="dd-popup" aria-labelledby="dd"'), ['base-ui/menu']);
	const controls = () => page.evaluate(() => document.getElementById('dd')!.getAttribute('aria-controls'));
	assert.equal(await controls(), null);
	await page.click('#dd');
	await settled(page);
	assert.equal(await controls(), 'dd-popup');
	await press(page, 'Escape');
	await page.waitForTimeout(100);
	assert.equal(await controls(), null);
	await page.close();
});

test('Base UI menu and select triggers carry data-pressed while their popup is open, as pressableTriggerOpenStateMapping maps it', async () => {
	for (const [markup, port, popup] of [
		[menu(['Profile', 'Billing']), 'base-ui/menu', 'dropdown-menu-trigger'],
		[select, 'base-ui/select', 'select-trigger'],
	] as const) {
		const page = await open(markup, [port]);
		const trigger = page.locator(`[data-slot="${popup}"]`);
		await trigger.focus();
		await press(page, 'Enter');
		assert.deepEqual(await trigger.evaluate((t) => [t.getAttribute('aria-expanded'), t.hasAttribute('data-popup-open'), t.hasAttribute('data-pressed')]), ['true', true, true], port);
		await press(page, 'Escape');
		assert.deepEqual(await trigger.evaluate((t) => [t.getAttribute('aria-expanded'), t.hasAttribute('data-popup-open'), t.hasAttribute('data-pressed')]), ['false', false, false], port);
		await page.close();
	}
	// A dialog's trigger maps only data-popup-open (triggerOpenStateMapping).
	const page = await open(`<button data-slot="dialog-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="dlg" type="button">Open Dialog</button><div data-mm-layer="dlg" hidden data-base-ui-portal><div role="dialog" data-slot="dialog-content" data-closed tabindex="-1"><button data-slot="dialog-close">Close</button></div></div>`, ['base-ui/dialog']);
	await page.getByText('Open Dialog').click();
	assert.deepEqual(await page.locator('#dlg').evaluate((t) => [t.hasAttribute('data-popup-open'), t.hasAttribute('data-pressed')]), [true, false]);
	await page.close();
});

test('an open Base UI menu or select locks page scroll as useScrollLock does with overlay scrollbars, and puts it back on close', async () => {
	for (const [markup, port, slot] of [
		[menu(['Profile', 'Billing']), 'base-ui/menu', 'dropdown-menu-trigger'],
		[select, 'base-ui/select', 'select-trigger'],
	] as const) {
		const page = await open(markup, [port]);
		// Headless Chromium's scroll bars take no width: the overlay branch, which hides overflow on the scrolling element.
		assert.equal(await page.evaluate(() => innerWidth - document.documentElement.clientWidth), 0);
		await page.locator(`[data-slot="${slot}"]`).focus();
		await press(page, 'Enter');
		assert.deepEqual(await page.evaluate(() => [document.body.style.overflowY, document.body.style.overflowX, document.documentElement.style.overflowY, document.documentElement.style.scrollbarGutter]), ['hidden', 'hidden', '', ''], port);
		await press(page, 'Escape');
		assert.deepEqual(await page.evaluate(() => [document.body.style.overflowY, document.body.style.overflowX]), ['', ''], port);
		await page.close();
	}
});

test('Tab in an open Base UI menu or select closes it and focuses what follows its trigger; Shift+Tab closes it onto the trigger', async () => {
	for (const [markup, port, slot] of [
		[menu(['Profile', 'Billing']), 'base-ui/menu', 'dropdown-menu-trigger'],
		[select, 'base-ui/select', 'select-trigger'],
	] as const) {
		const page = await open(markup, [port]);
		const trigger = page.locator(`[data-slot="${slot}"]`);
		await trigger.focus();
		await press(page, 'Enter');
		assert.equal(await trigger.getAttribute('aria-expanded'), 'true', port);
		await press(page, 'Tab');
		assert.equal(await trigger.getAttribute('aria-expanded'), 'false', port);
		assert.equal(await page.evaluate(() => document.activeElement?.id), 'after', port);
		await trigger.focus();
		await press(page, 'Enter');
		await page.keyboard.down('Shift');
		await press(page, 'Tab');
		await page.keyboard.up('Shift');
		assert.equal(await trigger.getAttribute('aria-expanded'), 'false', port);
		assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-slot')), slot, port);
		await page.close();
	}
});

test('Base UI menu keys: opening skips disabled items, the arrows loop over every item, End reaches a disabled last one, ArrowUp opens at the last', async () => {
	const page = await open(menu(['Disabled first', 'Profile', 'Billing', 'Settings', 'API'], ['Disabled first', 'API']), ['base-ui/menu']);
	await page.locator('#dd').focus();
	const steps: [string, string][] = [
		['Enter', 'true focus=Profile highlighted=Profile'],
		['ArrowDown', 'true focus=Billing highlighted=Billing'],
		['End', 'true focus=API highlighted=API'],
		['ArrowDown', 'true focus=Disabled first highlighted=Disabled first'],
		['ArrowUp', 'true focus=API highlighted=API'],
		['Home', 'true focus=Disabled first highlighted=Disabled first'],
		['Escape', 'false focus=trigger:Open highlighted=-'],
		['ArrowUp', 'true focus=Settings highlighted=Settings'],
		['Escape', 'false focus=trigger:Open highlighted=-'],
		[' ', 'true focus=Profile highlighted=Profile'],
	];
	for (const [key, expected] of steps) {
		await press(page, key);
		assert.equal(await state(page), expected, `after ${key}`);
	}
	await page.close();
});

test('Base UI menu typeahead: a letter moves to the next item starting with it, the same letter again cycles, a word matches as typed', async () => {
	const page = await open(menu(['Profile', 'Billing', 'Settings', 'Support', 'Sign out']), ['base-ui/menu']);
	// The typing session ends after 500 ms without a key: the page's clock is the test's, not the machine's.
	await page.clock.install();
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 10);
	const type = async (key: string) => {
		await page.keyboard.press(key);
		await page.clock.runFor(10);
	};
	await page.locator('#dd').focus();
	await type('Enter');
	for (const [key, expected] of [
		['s', 'Settings'],
		['s', 'Support'],
		['s', 'Sign out'],
		['s', 'Settings'],
	] as const) {
		await type(key);
		assert.equal(await state(page), `true focus=${expected} highlighted=${expected}`, `after ${key}`);
	}
	await page.clock.runFor(600);
	await type('b');
	assert.equal(await state(page), 'true focus=Billing highlighted=Billing');
	await page.clock.runFor(600);
	for (const key of ['s', 'i']) await type(key);
	assert.equal(await state(page), 'true focus=Sign out highlighted=Sign out');
	// Space continues a typing session rather than choosing the item.
	await page.clock.runFor(600);
	for (const key of ['s', 'i', 'g', 'n', ' ']) await type(key);
	assert.equal(await state(page), 'true focus=Sign out highlighted=Sign out');
	await page.close();
});


test('a Base UI menu opened by a press focuses its popup with nothing highlighted, each time; ArrowDown then highlights the first item', async () => {
	const page = await open(menu(['Profile', 'Billing', 'Settings']), ['base-ui/menu']);
	await page.locator('#dd').click();
	await settled(page);
	assert.equal(await state(page), 'true focus=popup highlighted=-');
	await page.getByText('Billing').hover();
	assert.equal(await state(page), 'true focus=Billing highlighted=Billing');
	await page.getByText('Billing').click();
	await settled(page);
	assert.equal(await state(page), 'false focus=trigger:Open highlighted=-');
	await page.locator('#dd').click();
	await settled(page);
	assert.equal(await state(page), 'true focus=popup highlighted=-');
	await press(page, 'ArrowDown');
	assert.equal(await state(page), 'true focus=Profile highlighted=Profile');
	await page.close();
});

test("a Base UI menu opened by a mouse press shows no focus ring: the press focuses its trigger, as useClick's mousedown leaves it to, and the popup takes focus after it", async () => {
	const page = await open(menu(['Profile', 'Billing', 'Settings']), ['base-ui/menu']);
	const focused = () => page.evaluate(() => (window as unknown as { log: string[] }).log);
	await page.evaluate(() => {
		const log: string[] = ((window as unknown as { log: string[] }).log = []);
		document.addEventListener('focusin', (e) => log.push((e.target as Element).id || (e.target as Element).getAttribute('role')!), true);
	});
	await page.locator('#dd').click();
	await settled(page);
	assert.deepEqual(await focused(), ['dd', 'menu']);
	assert.equal(await state(page), 'true focus=popup highlighted=-');
	assert.equal(await page.evaluate(() => document.activeElement!.matches(':focus-visible')), false);
	await page.close();
});

test("an open Base UI menu shows the focus guards convert renders beside its trigger: focus reaching the one after it from the menu closes it onto what follows the trigger, the one before it onto what precedes", async () => {
	const guard = (type = '') => `<span${type ? ` data-type="${type}"` : ''} aria-hidden="true" tabindex="0" data-base-ui-focus-guard hidden data-mm-shown-with="dd" style="position:fixed;width:1px;height:1px"></span>`;
	const page = await open(menu(['Profile', 'Billing']).replace('<button type="button" id="dd"', `${guard()}<button type="button" id="dd"`).replace('Open</button>', `Open</button>${guard()}${guard('outside')}${guard('outside')}`), ['base-ui/menu']);
	const stops = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main *')].filter((e) => e.tabIndex >= 0 && !e.closest('[hidden]') && e.getClientRects().length > 0).length);
	assert.equal(await stops(), 3);
	await page.locator('#dd').click();
	await settled(page);
	assert.equal(await stops(), 7, 'Before, the pre guard, the trigger, the post guard and the two outside guards, After');
	await page.evaluate(() => document.querySelectorAll<HTMLElement>('main [data-base-ui-focus-guard]')[1]!.focus());
	await settled(page);
	assert.equal(await state(page), 'false focus=After highlighted=-');
	await page.waitForTimeout(200);
	await page.locator('#dd').click();
	await settled(page);
	await page.evaluate(() => document.querySelector<HTMLElement>('main [data-base-ui-focus-guard]')!.focus());
	await settled(page);
	assert.equal(await state(page), 'false focus=Before highlighted=-');
	await page.waitForTimeout(200);
	assert.equal(await stops(), 3);
	await page.close();
});

test('the pointer leaving a Base UI menu item for the menu around it unhighlights it and focuses the menu', async () => {
	const page = await open(menu(['Profile', 'Billing']).replace('data-slot="dropdown-menu-content"', 'data-slot="dropdown-menu-content" style="padding:20px"'), ['base-ui/menu']);
	await page.locator('#dd').click();
	await page.getByText('Profile').hover();
	assert.equal(await state(page), 'true focus=Profile highlighted=Profile');
	const box = (await page.locator('[role="menu"]').boundingBox())!;
	await page.mouse.move(box.x + 5, box.y + 5, { steps: 3 });
	await settled(page);
	assert.equal(await state(page), 'true focus=popup highlighted=-');
	await page.close();
});

test("a Base UI submenu's trigger is an item of its menu: the arrows move past it and a press on it does not close the menu", async () => {
	const page = await open(menu(['Team', 'Invite users', 'New Team']).replace('data-slot="dropdown-menu-item">Invite users', 'data-slot="dropdown-menu-sub-trigger" aria-haspopup="menu" aria-expanded="false">Invite users'), ['base-ui/menu']);
	await page.locator('#dd').focus();
	for (const [key, expected] of [
		['Enter', 'true focus=Team highlighted=Team'],
		['ArrowDown', 'true focus=Invite users highlighted=Invite users'],
		['ArrowDown', 'true focus=New Team highlighted=New Team'],
	] as const) {
		await press(page, key);
		assert.equal(await state(page), expected, `after ${key}`);
	}
	await page.getByText('Invite users').click();
	await settled(page);
	assert.match(await state(page), /^true /);
	await page.close();
});

test('a Base UI menu that opens under a still pointer highlights nothing until the pointer moves, as Base UI highlights on mousemove', async () => {
	const page = await open(menu(['Profile', 'Billing']).replace('style="position:absolute;left:0;top:0"', 'style="position:absolute;left:0;top:0;width:300px"'), ['base-ui/menu']);
	await page.evaluate(() => {
		const t = document.getElementById('dd')!;
		Object.assign(t.style, { position: 'fixed', left: '0', top: '0', width: '300px', height: '40px', zIndex: '1' });
	});
	await page.mouse.move(150, 20);
	await page.mouse.down();
	await page.mouse.up();
	// The menu's first item now lies under the pointer.
	await page.evaluate(() => (document.getElementById('dd')!.style.pointerEvents = 'none'));
	await page.waitForTimeout(100);
	assert.equal(await state(page), 'true focus=popup highlighted=-');
	await page.mouse.move(152, 22);
	await settled(page);
	assert.equal(await state(page), 'true focus=Profile highlighted=Profile');
	await page.close();
});

test('the keys scroll the Base UI menu item they move to into view, as useListNavigation does for keyboard moves', async () => {
	const page = await open(menu(Array.from({ length: 30 }, (_, i) => `Item ${i + 1}`)), ['base-ui/menu']);
	await page.locator('#dd').focus();
	await press(page, 'Enter');
	const at = await page.evaluate(() => scrollY);
	await press(page, 'ArrowUp');
	assert.equal(await state(page), 'true focus=Item 30 highlighted=Item 30');
	assert.ok((await page.evaluate(() => scrollY)) > at, 'the page scrolled the last item into view');
	await page.close();
});

test('the side arrows in an open Base UI menubar menu open the next menu focused, with nothing highlighted', async () => {
	const bar = (id: string, text: string) => `<button type="button" role="menuitem" id="${id}" aria-haspopup="menu" aria-expanded="false" data-slot="menubar-trigger">${text}</button>`;
	const layer = (id: string, items: readonly string[]) => `<div data-base-ui-portal hidden data-mm-layer="${id}"><div role="presentation" style="position:absolute;left:0;top:0" data-closed><div tabindex="-1" role="menu" aria-labelledby="${id}" data-slot="menubar-content" data-closed>${items.map((t) => `<div role="menuitem" tabindex="-1" data-slot="menubar-item">${t}</div>`).join('')}</div></div></div>`;
	const page = await open(`<main style="padding:100px"><div role="menubar" data-slot="menubar">${bar('m1', 'File')}${bar('m2', 'Edit')}</div></main>${layer('m1', ['New Tab', 'Print'])}${layer('m2', ['Undo', 'Redo'])}`, ['base-ui/menu']);
	await page.locator('#m1').focus();
	await press(page, 'ArrowDown');
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'New Tab');
	await press(page, 'ArrowRight');
	assert.deepEqual(await page.evaluate(() => [document.getElementById('m2')!.getAttribute('aria-expanded'), document.activeElement?.getAttribute('aria-labelledby'), document.querySelectorAll('[data-highlighted]').length]), ['true', 'm2', 0]);
	await page.close();
});

test('switching between open Base UI menubar menus is instant (data-instant="group"): the old menu goes and the new one is in on the next frame, while a first open still fades in', async () => {
	const bar = (id: string, text: string) => `<button type="button" role="menuitem" id="${id}" aria-haspopup="menu" aria-expanded="false" data-slot="menubar-trigger">${text}</button>`;
	const layer = (id: string, items: readonly string[]) => `<div data-base-ui-portal hidden data-mm-layer="${id}"><div role="presentation" style="position:absolute;left:0;top:0" data-closed><div tabindex="-1" role="menu" aria-labelledby="${id}" data-slot="menubar-content" data-closed>${items.map((t) => `<div role="menuitem" tabindex="-1" data-slot="menubar-item">${t}</div>`).join('')}</div></div></div>`;
	// tw-animate's enter and exit as shadcn's menubar content uses them (duration-100).
	const css = '<style>@keyframes enter{from{opacity:0;transform:scale(.95)}}@keyframes exit{to{opacity:0;transform:scale(.95)}}[role=menu][data-open]{animation:enter 100ms}[role=menu][data-closed]{animation:exit 100ms}</style>';
	const page = await open(`${css}<main style="padding:100px"><div role="menubar" data-slot="menubar">${bar('m1', 'File')}${bar('m2', 'Edit')}</div></main>${layer('m1', ['New Tab', 'Print'])}${layer('m2', ['Undo', 'Redo'])}`, ['base-ui/menu']);
	// The animation clock stands still, so a fade reads its first frame however late the read comes; only the part's own finish() moves it.
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Animation.enable');
	await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });
	const frame = () =>
		page.evaluate(() => new Promise<string[]>((done) => requestAnimationFrame(() => done([...document.querySelectorAll<HTMLElement>('[role=menu]')].filter((m) => m.getClientRects().length).map((m) => `${m.getAttribute('aria-labelledby')} ${Number(getComputedStyle(m).opacity).toFixed(2)} ${m.getAttribute('data-instant') ?? '-'}`)))));
	await page.locator('#m1').click();
	assert.deepEqual(await frame(), ['m1 0.00 -'], 'a first open fades in');
	await page.evaluate(() => document.querySelector('[role=menu][aria-labelledby=m1]')!.getAnimations().forEach((a) => a.finish()));
	await page.locator('#m2').hover();
	assert.deepEqual(await frame(), ['m2 1.00 group'], 'no fade either way on a switch');
	assert.equal(await page.evaluate(() => document.querySelector('[role=menu][aria-labelledby=m1]')!.getAttribute('data-instant')), 'group');
	await page.close();
});

test('the arrows, Home and End rove focus and the Tab stop between closed Base UI menubar triggers, looping, as its CompositeRoot does', async () => {
	const bar = (id: string, text: string, i: number) => `<button type="button" role="menuitem" id="${id}" tabindex="${i ? -1 : 0}" aria-haspopup="menu" aria-expanded="false" data-slot="menubar-trigger">${text}</button>`;
	const page = await open(`<main style="padding:100px"><div role="menubar" data-slot="menubar">${['File', 'Edit', 'View'].map((t, i) => bar(`m${i}`, t, i)).join('')}</div></main>`, ['base-ui/menu']);
	await page.locator('#m0').focus();
	const at = () => page.evaluate(() => `${document.activeElement?.textContent} ${[...document.querySelectorAll('[data-slot="menubar-trigger"]')].map((t) => (t as HTMLElement).tabIndex).join(',')}`);
	for (const [key, expected] of [
		['ArrowRight', 'Edit -1,0,-1'],
		['ArrowRight', 'View -1,-1,0'],
		['ArrowRight', 'File 0,-1,-1'],
		['ArrowLeft', 'View -1,-1,0'],
		['Home', 'File 0,-1,-1'],
		['End', 'View -1,-1,0'],
	] as const) {
		await press(page, key);
		assert.equal(await at(), expected, `after ${key}`);
	}
	await page.close();
});

const disabledSelect = select.replace('data-slot="select-item"><div>Grapes', 'data-slot="select-item" aria-disabled="true" data-disabled=""><div>Grapes').replace(/data-slot="select-item"><div>(\w+)</g, (_, f: string) => `data-slot="select-item" data-mm-value="${f.toLowerCase()}"><div>${f}<`);
const selectState = (page: Page) => page.evaluate(() => `${document.querySelector('[data-slot="select-value"]')!.textContent} input=${(document.getElementById('base-ui-x-hidden-input') as HTMLInputElement).value}`);
async function withValue(page: Page): Promise<void> {
	await page.evaluate(() => document.querySelector('[data-slot="select-trigger"]')!.addEventListener('mmchoose', (e) => (document.querySelector('[data-slot="select-value"]')!.textContent = (e as CustomEvent<string>).detail)));
}

test('Base UI select keys: ArrowUp opens at the last enabled option, the arrows stop at the ends and on disabled options, which cannot be chosen', async () => {
	const page = await open(disabledSelect.replace('<div>Pineapple', '<div>Pineapple</div></div><div role="option" aria-selected="false" tabindex="-1" data-slot="select-item" aria-disabled="true" data-disabled=""><div>Kiwi'), ['base-ui/select']);
	await page.locator('#base').focus();
	for (const [key, expected] of [
		['ArrowUp', 'true focus=Pineapple highlighted=Pineapple'],
		['ArrowDown', 'true focus=Kiwi highlighted=Kiwi'],
		['ArrowDown', 'true focus=Kiwi highlighted=Kiwi'],
		['Enter', 'true focus=Kiwi highlighted=Kiwi'],
		['Home', 'true focus=Apple highlighted=Apple'],
		['ArrowUp', 'true focus=Apple highlighted=Apple'],
		['Escape', 'false focus=trigger:Select a fruit highlighted=-'],
		['ArrowDown', 'true focus=Apple highlighted=Apple'],
	] as const) {
		await press(page, key);
		assert.equal((await state(page)).replace(/ highlighted=.*\|/, ' highlighted='), expected, `after ${key}`);
	}
	await page.close();
});

test("choosing a Base UI select option shows the label convert recorded for it, not the option's own text, as Select.Value shows the Root's items' label", async () => {
	const months = select.replace(/data-slot="select-item"><div>(\w+)</g, (_, f: string) => (f === 'Banana' ? 'data-slot="select-item" data-mm-value="02" data-mm-text="02"><div>٠٢<' : `data-slot="select-item"><div>${f}<`));
	const page = await open(months, ['base-ui/select']);
	await withValue(page);
	await page.locator('#base').click();
	await page.locator('[role="option"]', { hasText: '٠٢' }).click();
	await settled(page);
	assert.equal(await selectState(page), '02 input=02');
	// Reopened, the chosen option is the one selected.
	await press(page, 'Enter');
	assert.equal(await page.locator('[role="option"][aria-selected="true"]').textContent(), '٠٢');
	await page.close();
});

test('Base UI select typeahead: open, a letter highlights the next enabled option starting with it; closed, it chooses it; the hidden input takes the value', async () => {
	const page = await open(disabledSelect, ['base-ui/select']);
	await withValue(page);
	await page.locator('#base').focus();
	await press(page, 'Enter');
	for (const [key, expected] of [
		['b', 'Banana'],
		['b', 'Blueberry'],
		['g', 'Blueberry'],
	] as const) {
		await press(page, key);
		assert.match(await state(page), new RegExp(`^true focus=${expected} `), `after ${key}`);
	}
	await page.waitForTimeout(600);
	await press(page, 'p');
	await press(page, 'Enter');
	assert.equal(await selectState(page), 'Pineapple input=pineapple');
	assert.match(await state(page), /^false focus=trigger/);
	await page.waitForTimeout(600);
	await press(page, 'a');
	assert.equal(await selectState(page), 'Apple input=apple');
	assert.match(await state(page), /^false /, 'typing on a closed select does not open it');
	await page.close();
});

test("a closed Base UI select's backdrop goes inert at once and away once the list's exit ends, as InternalBackdrop unmounts with the list", async () => {
	const page = await open(select, ['base-ui/select']);
	const backdrop = () => page.evaluate(() => { const b = document.querySelector<HTMLElement>('[data-base-ui-inert]')!; return `${b.hidden ? 'hidden' : 'shown'}${b.hasAttribute('inert') ? ' inert' : ''}`; });
	await page.locator('#base').focus();
	await press(page, 'Enter');
	assert.equal(await backdrop(), 'shown');
	await press(page, 'Escape');
	await page.waitForTimeout(100);
	assert.equal(await backdrop(), 'hidden inert');
	await press(page, 'Enter');
	assert.equal(await backdrop(), 'shown');
	await page.close();
});

// A tapped select is placed on its side (SelectPositioner turns alignItemWithTrigger off for touch), so the stub places
// it below its anchor as Floating UI would, rather than at the page's corner over the trigger.
const BELOW_STUB = `export const computePosition = async (anchor, floating, o) => { const r = anchor.getBoundingClientRect(); return { x: r.left, y: r.bottom, placement: o.placement, middlewareData: {} }; };
export const autoUpdate = () => () => {};
export const arrow = () => ({}), flip = () => ({}), hide = () => ({}), limitShift = () => ({}), offset = () => ({}), shift = () => ({}), size = () => ({});`;

test('a tap opens an item-aligned Base UI select and leaves it open on the chosen value, as SelectRoot opens on the mousedown that follows the touch, after the tap has hit the trigger', async () => {
	const chosen = select.replace('<span data-slot="select-value">Select a fruit', '<span data-slot="select-value">Banana').replace('aria-selected="false" tabindex="-1" data-slot="select-item"><div>Banana', 'aria-selected="true" tabindex="-1" data-slot="select-item"><div>Banana');
	const page = await open(chosen, ['base-ui/select'], {}, BELOW_STUB, true);
	await withValue(page);
	await page.locator('#base').tap();
	await settled(page);
	assert.match(await state(page), /^true focus=Banana highlighted=Banana/, 'the tap that opened the list did not choose the option it put under the finger');
	assert.equal(await selectState(page), 'Banana input=');
	await page.locator('[role="option"]', { hasText: 'Grapes' }).tap();
	await settled(page);
	assert.equal(await selectState(page), 'Grapes input=');
	assert.match(await state(page), /^false /);
	await page.locator('#base').tap();
	await settled(page);
	assert.match(await state(page), /^true focus=Grapes highlighted=Grapes/);
	await page.close();
});

test('the pointer leaving a Base UI select option for no other unhighlights it and focuses the select popup', async () => {
	const page = await open(select, ['base-ui/select']);
	await page.locator('#base').click();
	await page.locator('[role="option"]', { hasText: 'Banana' }).hover();
	assert.match(await state(page), /^true focus=Banana highlighted=Banana/);
	await page.mouse.move(990, 790, { steps: 3 });
	await settled(page);
	assert.equal(await page.evaluate(() => [document.activeElement?.getAttribute('data-slot'), document.querySelectorAll('[data-highlighted]').length].join(' ')), 'select-content 0');
	await page.close();
});

// A dropdown menu with a submenu as convert renders it: the submenu's own portal is a layer keyed by its menu's key and
// its trigger's place, which its trigger carries (captureBaseSubmenus).
const withSub = (dir = 'ltr') =>
	menu(['Team', 'Invite users', 'New Team'])
		.replace('<main ', `<main dir="${dir}" `)
		.replace('<div tabindex="-1" role="menu"', `<div tabindex="-1" dir="${dir}" role="menu"`)
		.replace('data-slot="dropdown-menu-item">Invite users', 'data-slot="dropdown-menu-sub-trigger" id="sub1" aria-haspopup="menu" aria-expanded="false" data-mm-key="dd-sub-1" style="display:block;width:200px">Invite users') +
	`<div data-base-ui-portal hidden data-mm-layer="dd-sub-1"><div data-side="right" data-align="start" data-nested role="presentation" style="position:absolute;left:400px;top:0" data-closed><div tabindex="-1" dir="${dir}" role="menu" data-nested aria-labelledby="sub1" data-slot="dropdown-menu-sub-content" data-closed style="width:200px">${['Email', 'Message'].map((t) => `<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item">${t}</div>`).join('')}</div></div></div>`;
const subState = (page: Page) =>
	page.evaluate(() => {
		const sub = document.getElementById('sub1')!;
		const open = !document.querySelector<HTMLElement>('[data-mm-layer="dd-sub-1"]')!.hidden && sub.getAttribute('aria-expanded') === 'true';
		const at = document.activeElement;
		const focus = at?.matches('[role="menu"]') ? (at.hasAttribute('data-nested') ? 'submenu' : 'menu') : at?.textContent?.trim();
		const highlighted = [...document.querySelectorAll('[data-highlighted]')].map((e) => e.textContent?.trim()).join('|') || '-';
		return `menu=${document.getElementById('dd')!.getAttribute('aria-expanded')} sub=${open} focus=${focus} highlighted=${highlighted}${sub.hasAttribute('data-popup-open') ? ' popup-open' : ''}${sub.hasAttribute('data-pressed') ? ' pressed' : ''}`;
	});

test('a Base UI submenu from the keyboard: ArrowRight, Enter or Space open it on its first item, ArrowLeft and Escape close it back onto its trigger', async () => {
	const page = await open(withSub(), ['base-ui/menu']);
	await page.locator('#dd').focus();
	for (const [key, expected] of [
		['Enter', 'menu=true sub=false focus=Team highlighted=Team'],
		['ArrowDown', 'menu=true sub=false focus=Invite users highlighted=Invite users'],
		['ArrowRight', 'menu=true sub=true focus=Email highlighted=Email popup-open'],
		['ArrowDown', 'menu=true sub=true focus=Message highlighted=Message popup-open'],
		['ArrowLeft', 'menu=true sub=false focus=Invite users highlighted=Invite users'],
		['Enter', 'menu=true sub=true focus=Email highlighted=Email popup-open'],
		['Escape', 'menu=true sub=false focus=Invite users highlighted=Invite users'],
		[' ', 'menu=true sub=true focus=Email highlighted=Email popup-open'],
		['Tab', 'menu=true sub=false focus=Invite users highlighted=Invite users'],
		['ArrowRight', 'menu=true sub=true focus=Email highlighted=Email popup-open'],
		['Enter', 'menu=false sub=false focus=Open highlighted=-'],
	] as const) {
		await press(page, key);
		assert.equal(await subState(page), expected, `after ${key}`);
	}
	await page.close();
});

test('a Base UI submenu right to left opens with ArrowLeft and closes with ArrowRight', async () => {
	const page = await open(withSub('rtl'), ['base-ui/menu']);
	await page.locator('#dd').focus();
	for (const key of ['Enter', 'ArrowDown']) await press(page, key);
	await press(page, 'ArrowLeft');
	assert.equal(await subState(page), 'menu=true sub=true focus=Email highlighted=Email popup-open');
	await press(page, 'ArrowRight');
	assert.equal(await subState(page), 'menu=true sub=false focus=Invite users highlighted=Invite users');
	await page.close();
});

test('a Base UI submenu opens once the pointer rests on its trigger, focus staying there; choosing in it closes every menu', async () => {
	const page = await open(withSub(), ['base-ui/menu']);
	await page.locator('#dd').click();
	await page.getByText('Invite users').hover();
	await page.waitForTimeout(250);
	assert.equal(await subState(page), 'menu=true sub=true focus=Invite users highlighted=Invite users popup-open');
	const box = (await page.getByText('Message').boundingBox())!;
	await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 4 });
	await settled(page);
	assert.equal(await subState(page), 'menu=true sub=true focus=Message highlighted=Message popup-open');
	await page.getByText('Message').click();
	await settled(page);
	assert.equal(await subState(page), 'menu=false sub=false focus=Open highlighted=-');
	assert.equal(await page.evaluate(() => document.querySelector<HTMLElement>('[data-slot="dropdown-menu-content"]')!.style.pointerEvents), '');
	await page.close();
});

test("a mouse press on a Base UI submenu trigger does not open it: the pointer's 100 ms rest does, as useClick ignores the mouse with openOnHover", async () => {
	const page = await open(withSub(), ['base-ui/menu']);
	await page.locator('#dd').click();
	const box = (await page.getByText('Invite users').boundingBox())!;
	await page.mouse.move(box.x + 20, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.up();
	await settled(page);
	assert.match(await subState(page), /sub=false/, 'still closed right after the press');
	await page.waitForTimeout(250);
	assert.match(await subState(page), /sub=true/, 'open once the pointer rested 100 ms');
	await page.close();
});

test('the pointer leaving a Base UI submenu trigger away from its submenu closes the submenu, with nothing highlighted', async () => {
	const page = await open(withSub(), ['base-ui/menu']);
	await page.locator('#dd').click();
	await page.getByText('Invite users').hover();
	await page.waitForTimeout(250);
	assert.match(await subState(page), /sub=true/);
	// The jump a test pointer makes: while the submenu shields its menu, New Team is not hovered.
	const box = (await page.getByText('New Team').boundingBox())!;
	await page.mouse.move(box.x + 30, box.y + box.height / 2);
	await settled(page);
	assert.equal(await subState(page), 'menu=true sub=false focus=menu highlighted=-');
	await page.mouse.move(box.x + 40, box.y + box.height / 2);
	await settled(page);
	assert.equal(await subState(page), 'menu=true sub=false focus=New Team highlighted=New Team');
	await page.close();
});

test('a press in the menu a Base UI submenu opened from closes only the submenu; a press outside both closes both', async () => {
	const page = await open(withSub().replace('data-slot="dropdown-menu-content" data-closed', 'data-slot="dropdown-menu-content" data-closed style="padding:20px"'), ['base-ui/menu']);
	await page.locator('#dd').focus();
	for (const key of ['Enter', 'ArrowDown', 'ArrowRight']) await press(page, key);
	assert.match(await subState(page), /sub=true/);
	await settled(page);
	const box = (await page.locator('[data-slot="dropdown-menu-content"]').boundingBox())!;
	await page.mouse.click(box.x + box.width - 5, box.y + box.height - 5);
	await settled(page);
	assert.match(await subState(page), /^menu=true sub=false focus=menu/);
	for (const key of ['ArrowDown', 'ArrowDown', 'ArrowRight']) await press(page, key);
	assert.match(await subState(page), /^menu=true sub=true/);
	await settled(page);
	await page.mouse.click(990, 790);
	await settled(page);
	assert.match(await subState(page), /^menu=false sub=false/);
	await page.close();
});

test('a Base UI context menu opened under the pointer highlights nothing until it moves; ArrowLeft closes it, as its root is nested in the trigger area', async () => {
	const page = await open(
		`<main style="padding:20px"><div data-slot="context-menu-trigger" data-mm-key="ctx" style="width:600px;height:300px;border:1px dashed">Right click here</div></main>
		<div data-base-ui-portal hidden data-mm-layer="ctx"><div role="presentation" style="position:absolute;left:0;top:0" data-closed><div tabindex="-1" role="menu" data-slot="context-menu-content" data-closed style="width:200px">${['Back', 'Forward', 'Reload'].map((t) => `<div role="menuitem" tabindex="-1" data-slot="context-menu-item">${t}</div>`).join('')}</div></div></div>`,
		['base-ui/context-menu'],
	);
	// The stub places the menu at the page's corner: under the pointer that opens it.
	await page.mouse.click(30, 30, { button: 'right' });
	await settled(page);
	const st = () => page.evaluate(() => `${!document.querySelector<HTMLElement>('[data-mm-layer="ctx"]')!.hidden} focus=${document.activeElement?.getAttribute('role') ?? document.activeElement?.tagName} highlighted=${[...document.querySelectorAll('[data-highlighted]')].map((e) => e.textContent).join('|') || '-'} pressed=${document.querySelector('[data-slot="context-menu-trigger"]')!.hasAttribute('data-pressed')}`);
	assert.equal(await st(), 'true focus=menu highlighted=- pressed=true');
	await press(page, 'ArrowDown');
	assert.equal(await st(), 'true focus=menuitem highlighted=Back pressed=true');
	await press(page, 'ArrowLeft');
	assert.equal(await st(), 'false focus=BODY highlighted=- pressed=false');
	await page.close();
});

test("a left click in a Base UI context menu's trigger area while its menu is open closes it, as a press outside its popup", async () => {
	const page = await open(
		`<main style="padding:20px"><div data-slot="context-menu-trigger" data-mm-key="ctx" style="width:600px;height:300px;border:1px dashed">Right click here</div></main>
		<div data-base-ui-portal hidden data-mm-layer="ctx"><div role="presentation" style="position:absolute;left:0;top:0" data-closed><div tabindex="-1" role="menu" data-slot="context-menu-content" data-closed style="width:200px">${['Back', 'Forward', 'Reload'].map((t) => `<div role="menuitem" tabindex="-1" data-slot="context-menu-item">${t}</div>`).join('')}</div></div></div>`,
		['base-ui/context-menu'],
	);
	const st = () => page.evaluate(() => `open=${!document.querySelector<HTMLElement>('[data-mm-layer="ctx"]')!.hidden} pressed=${document.querySelector('[data-slot="context-menu-trigger"]')!.hasAttribute('data-pressed')} focus=${document.activeElement?.tagName}`);
	await page.mouse.click(30, 30, { button: 'right' });
	await settled(page);
	assert.equal(await st(), 'open=true pressed=true focus=DIV');
	await page.mouse.click(550, 250);
	await page.waitForTimeout(300);
	assert.equal(await st(), 'open=false pressed=false focus=BODY');
	await page.close();
});

test("an open Base UI context menu hides the page from assistive technology and marks it, as its modal focus manager's markOthers does, leaving its submenu's portal alone; its trigger area carries data-popup-open", async () => {
	const page = await open(
		`<main style="padding:20px"><div data-slot="context-menu-trigger" data-mm-key="ctx" style="width:600px;height:300px;border:1px dashed">Right click here</div></main><div aria-live="polite" id="live"></div>
		<div data-base-ui-portal hidden data-mm-layer="ctx"><div role="presentation" style="position:absolute;left:0;top:0" data-closed><div tabindex="-1" role="menu" data-slot="context-menu-content" data-closed style="width:200px"><div role="menuitem" tabindex="-1" data-slot="context-menu-item">Back</div><div role="menuitem" tabindex="-1" id="sub1" aria-haspopup="menu" aria-expanded="false" data-mm-key="ctx-sub-1" data-slot="context-menu-sub-trigger">More Tools</div></div></div></div>
		<div data-base-ui-portal hidden data-mm-layer="ctx-sub-1"><div data-side="right" data-align="start" data-nested role="presentation" style="position:absolute;left:400px;top:0" data-closed><div tabindex="-1" role="menu" data-nested aria-labelledby="sub1" data-slot="context-menu-sub-content" data-closed style="width:200px"><div role="menuitem" tabindex="-1" data-slot="context-menu-item">Save Page</div></div></div></div>`,
		['base-ui/context-menu'],
	);
	const marks = () => page.evaluate(() => ['main', '#live', '[data-mm-layer="ctx"]', '[data-mm-layer="ctx-sub-1"]'].map((s) => { const el = document.querySelector(s)!; return `${el.getAttribute('aria-hidden') ?? '-'}${el.hasAttribute('data-base-ui-inert') ? ' inert' : ''}`; }).join(', ') + ` | ${document.querySelector('[data-slot="context-menu-trigger"]')!.hasAttribute('data-popup-open')}`);
	assert.equal(await marks(), '-, -, -, - | false');
	await page.mouse.click(30, 30, { button: 'right' });
	await settled(page);
	assert.equal(await marks(), 'true inert, - inert, -, - | true');
	await press(page, 'Escape');
	await page.waitForTimeout(100);
	assert.equal(await marks(), '-, -, -, - | false');
	await page.close();
});

test("a click on a Base UI context menu's submenu trigger leaves the menu open and its submenu opens; choosing in the submenu closes both", async () => {
	const page = await open(
		`<main style="padding:20px"><div data-slot="context-menu-trigger" data-mm-key="ctx" style="width:600px;height:300px;border:1px dashed">Right click here</div></main>
		<div data-base-ui-portal hidden data-mm-layer="ctx"><div role="presentation" style="position:absolute;left:0;top:0" data-closed><div tabindex="-1" role="menu" data-slot="context-menu-content" data-closed style="width:200px"><div role="menuitem" tabindex="-1" data-slot="context-menu-item">Back</div><div role="menuitem" tabindex="-1" id="sub1" aria-haspopup="menu" aria-expanded="false" data-mm-key="ctx-sub-1" data-slot="context-menu-sub-trigger">More Tools</div></div></div></div>
		<div data-base-ui-portal hidden data-mm-layer="ctx-sub-1"><div data-side="right" data-align="start" data-nested role="presentation" style="position:absolute;left:400px;top:0" data-closed><div tabindex="-1" role="menu" data-side="right" data-align="start" data-nested aria-labelledby="sub1" data-slot="context-menu-sub-content" data-closed style="width:200px">${['Save Page', 'Developer Tools'].map((t) => `<div role="menuitem" tabindex="-1" data-slot="context-menu-item">${t}</div>`).join('')}</div></div></div>`,
		['base-ui/context-menu'],
	);
	const st = () => page.evaluate(() => `menu=${!document.querySelector<HTMLElement>('[data-mm-layer="ctx"]')!.hidden} sub=${!document.querySelector<HTMLElement>('[data-mm-layer="ctx-sub-1"]')!.hidden && document.getElementById('sub1')!.getAttribute('aria-expanded') === 'true'}`);
	await page.mouse.click(30, 30, { button: 'right' });
	await settled(page);
	assert.equal(await st(), 'menu=true sub=false');
	await page.getByText('More Tools').click();
	await page.waitForTimeout(250);
	assert.equal(await st(), 'menu=true sub=true');
	const box = (await page.getByText('Save Page').boundingBox())!;
	await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 4 });
	await settled(page);
	assert.equal(await st(), 'menu=true sub=true');
	await page.getByText('Save Page').click();
	await settled(page);
	assert.equal(await st(), 'menu=false sub=false');
	await page.close();
});

test('a Base UI select placed below its trigger (no alignItemWithTrigger) stays aligned to its start, as its positioner says', async () => {
	// Floating UI's autoUpdate runs a placement again later (a resize, a layout shift): only the select's own may.
	const floating = `export const computePosition = async (anchor, floating, o) => ({ x: o.placement.endsWith('-start') ? 10 : 99, y: 0, placement: o.placement, middlewareData: {} });
export const autoUpdate = (a, f, update) => { const t = setTimeout(update, 50); return () => clearTimeout(t); };
export const arrow = () => ({}), flip = () => ({}), hide = () => ({}), limitShift = () => ({}), offset = () => ({}), shift = () => ({}), size = () => ({});`;
	const page = await open(`<main style="padding:100px"><button type="button" id="cur" role="combobox" aria-haspopup="listbox" aria-expanded="false" data-slot="select-trigger">$</button></main>
	<div data-base-ui-portal hidden data-mm-layer="cur"><div role="presentation" data-base-ui-inert style="position:fixed;inset:0"></div><div data-side="bottom" data-align="start" role="presentation" style="position:absolute;left:0;top:0" data-closed><div tabindex="-1" role="presentation" data-slot="select-content" data-closed><div role="listbox"><div role="option" aria-selected="true" tabindex="-1" data-slot="select-item"><div>$ US Dollar</div></div><div role="option" aria-selected="false" tabindex="-1" data-slot="select-item"><div>€ Euro</div></div></div></div></div></div>`, ['base-ui/select'], {}, floating);
	await page.locator('#cur').click();
	await page.waitForTimeout(200);
	assert.equal(await page.evaluate(() => document.querySelector<HTMLElement>('[data-mm-layer="cur"] > [data-side]')!.style.transform), 'translate(10px, 0px)');
	await page.close();
});

// Floating UI as the part calls it: which element anchors the popup and the offsets it is placed with.
const RECORDING_FLOATING = `export const computePosition = async (anchor, floating, o) => { window.placed = { anchor: anchor.getAttribute('data-slot') ?? anchor.tagName, placement: o.placement, middleware: o.middleware.map((m) => m && m.options) }; return { x: 0, y: 0, placement: o.placement, middlewareData: {} }; };
export const autoUpdate = () => () => {};
export const arrow = () => ({}), flip = () => ({}), hide = () => ({}), limitShift = () => ({}), size = () => ({}), shift = () => ({});
export const offset = (options) => ({ options });`;
const combo = (input: string, content: string) => `<main style="padding:100px">${input}</main><div data-base-ui-portal hidden data-mm-layer="c1"><div role="presentation" data-side="bottom" data-align="start" style="position:absolute"><div data-slot="combobox-content" data-side="bottom" data-align="start" ${content} data-closed><div role="listbox" id="c1-list"><div role="option" aria-selected="false" tabindex="-1">Next.js</div></div></div></div></div>`;

test("a Base UI combobox with chips is placed off its chips, the anchor shadcn hands its content (data-chips)", async () => {
	const page = await open(combo('<div data-slot="combobox-chips" style="width:320px"><span>chip</span><input id="c1" role="combobox" aria-haspopup="listbox" aria-expanded="false" data-slot="combobox-chip-input"></div>', 'data-chips="true"'), ['base-ui/combobox'], {}, RECORDING_FLOATING);
	await page.locator('#c1').click();
	await page.waitForTimeout(100);
	assert.equal(await page.evaluate(() => (window as unknown as { placed: { anchor: string } }).placed.anchor), 'combobox-chips');
	await page.close();
});

test("a Base UI combobox's own alignOffset (convert reads it per instance) moves its popup along its side", async () => {
	const page = await open(combo('<div data-slot="input-group"><input id="c1" role="combobox" aria-haspopup="listbox" aria-expanded="false" data-slot="input-group-control"></div>', 'data-chips="false" data-mm-align-offset="-28" data-mm-side-offset="6"'), ['base-ui/combobox'], {}, RECORDING_FLOATING);
	await page.locator('#c1').click();
	await page.waitForTimeout(100);
	const placed = await page.evaluate(() => (window as unknown as { placed: { anchor: string; middleware: unknown[] } }).placed);
	assert.equal(placed.anchor, 'input-group-control');
	assert.deepEqual(placed.middleware[0], { mainAxis: 6, crossAxis: -28, alignmentAxis: -28 });
	await page.close();
});

// Floating UI as the positioner calls it, recording each flip's options in order.
const FLIP_RECORDING = `export const computePosition = async (anchor, floating, o) => { (window.flips ??= []).push(o.middleware.filter((m) => m && m.name === 'flip').map((m) => m.options.fallbackAxisSideDirection)[0]); return { x: 0, y: 0, placement: o.placement, middlewareData: {} }; };
export const autoUpdate = () => () => {};
export const arrow = () => ({}), hide = () => ({}), limitShift = () => ({}), size = () => ({}), shift = () => ({}), offset = () => ({});
export const flip = (options) => ({ name: 'flip', options });`;

test("a Base UI menu's root popup flips only along its side (DROPDOWN_COLLISION_AVOIDANCE); its submenu may fall back to the other axis", async () => {
	const page = await open(withSub(), ['base-ui/menu'], {}, FLIP_RECORDING);
	await page.locator('#dd').click();
	await settled(page);
	await page.locator('#sub1').hover();
	await page.waitForTimeout(300);
	assert.deepEqual([...new Set(await page.evaluate(() => (window as unknown as { flips: string[] }).flips))], ['none', 'end']);
	await page.close();
});

test('a Base UI select flips only along its side, as its positioner never falls back to the other axis', async () => {
	const page = await open(select.replace('data-side="none" data-align="center" role="presentation"', 'data-side="bottom" data-align="start" role="presentation"').replace('<div data-side="none" tabindex="-1"', '<div data-side="bottom" tabindex="-1"'), ['base-ui/select'], {}, FLIP_RECORDING);
	await page.locator('#base').click();
	await settled(page);
	assert.deepEqual([...new Set(await page.evaluate(() => (window as unknown as { flips: string[] }).flips))], ['none']);
	await page.close();
});

// A context menu with a plain item, a checkbox and a radio item; `marks` adds convert's per-instance closeOnClick.
const choiceMenu = (marks: Record<string, string> = {}) => `<main style="padding:20px"><div data-slot="context-menu-trigger" data-mm-key="ctx" style="width:600px;height:300px;border:1px dashed">Right click here</div></main>
	<div data-base-ui-portal hidden data-mm-layer="ctx"><div role="presentation" style="position:absolute;left:0;top:0" data-closed><div tabindex="-1" role="menu" data-slot="context-menu-content" data-closed style="width:200px">${[
		['menuitem', 'Back'],
		['menuitemcheckbox', 'Show Full URLs'],
		['menuitemradio', 'Colm Tuite'],
	]
		.map(([role, t]) => `<div role="${role}" tabindex="-1"${role === 'menuitem' ? '' : ' aria-checked="false"'}${marks[t!] === undefined ? '' : ` data-mm-close-on-click="${marks[t!]}"`}>${t}</div>`)
		.join('')}</div></div></div>`;

test("a press on a Base UI context menu's checkbox or radio item leaves the menu open, a plain item closes it, as each item's closeOnClick default says", async () => {
	const page = await open(choiceMenu(), ['base-ui/context-menu']);
	const shown = () => page.evaluate(() => !document.querySelector<HTMLElement>('[data-mm-layer="ctx"]')!.hidden);
	await page.mouse.click(30, 30, { button: 'right' });
	await settled(page);
	for (const item of ['Show Full URLs', 'Colm Tuite']) {
		await page.getByText(item).click();
		await settled(page);
		assert.equal(await shown(), true, item);
	}
	await page.getByText('Back').click();
	await settled(page);
	assert.equal(await shown(), false);
	await page.close();
});

test('a Base UI menu item given closeOnClick, as convert writes it per instance, closes or keeps the menu open as told', async () => {
	const page = await open(choiceMenu({ 'Show Full URLs': 'true', Back: 'false' }), ['base-ui/context-menu']);
	const shown = () => page.evaluate(() => !document.querySelector<HTMLElement>('[data-mm-layer="ctx"]')!.hidden);
	await page.mouse.click(30, 30, { button: 'right' });
	await settled(page);
	await page.getByText('Back').click();
	await settled(page);
	assert.equal(await shown(), true);
	await page.getByText('Show Full URLs').click();
	await settled(page);
	assert.equal(await shown(), false);
	await page.close();
});

test('a Base UI dropdown radio item given closeOnClick closes the menu; one without it keeps it open', async () => {
	const page = await open(menu(['Apple', 'Banana']).replace('<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item">Apple', '<div role="menuitemradio" aria-checked="false" tabindex="-1" data-mm-close-on-click="true">Apple').replace('<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item">Banana', '<div role="menuitemradio" aria-checked="false" tabindex="-1">Banana'), ['base-ui/menu']);
	await page.getByText('Open').click();
	await settled(page);
	await page.getByText('Banana').click();
	await settled(page);
	assert.match(await state(page), /^true /);
	await page.getByText('Apple').click();
	await settled(page);
	assert.match(await state(page), /^false /);
	await page.close();
});

test('an opening Base UI submenu is painted over its menu, as its portal mounts it last, though convert rendered it first', async () => {
	const [menuPart, subPart] = withSub().split(/(?=<div data-base-ui-portal hidden data-mm-layer="dd-sub-1")/);
	const page = await open(subPart!.replace('role="presentation" style="position:absolute;', 'role="presentation" style="z-index:50;position:absolute;') + menuPart!.replaceAll('role="presentation" style="position:absolute;', 'role="presentation" style="z-index:50;position:absolute;'), ['base-ui/menu']);
	await page.locator('#dd').focus();
	await press(page, 'Enter');
	await press(page, 'ArrowDown');
	await press(page, 'ArrowRight');
	assert.match(await subState(page), /sub=true/);
	// The stub leaves the submenu on its menu: the point over its first item is in both.
	const email = (await page.getByText('Email').boundingBox())!;
	assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('[role="menu"]')?.getAttribute('aria-labelledby'), [email.x + 5, email.y + 5]), 'sub1');
	await page.close();
});

test('an item-aligned Base UI select that closes takes the unplaced positioner styles at once (absolute at 0,0, hidden, inert to the pointer, its popup no longer stretched), and is placed again when it reopens', async () => {
	// The popup's captured style holds the stretch alignItemWithTrigger gives it; a focus guard comes before it.
	const page = await open(select.replace('<div data-side="none" tabindex="-1" role="presentation" data-slot="select-content" data-closed>', '<span aria-hidden="true" tabindex="0" data-base-ui-focus-guard></span><div data-side="none" tabindex="-1" role="presentation" data-slot="select-content" data-closed style="height: 100%">'), ['base-ui/select']);
	const read = () =>
		page.evaluate(() => {
			const positioner = document.querySelector<HTMLElement>('[data-mm-layer="base"] > [data-side="none"]')!;
			const popup = positioner.querySelector<HTMLElement>('[data-slot="select-content"]')!;
			return `${positioner.style.position} ${positioner.style.left} ${positioner.style.opacity || '-'} ${positioner.style.pointerEvents || '-'} popup:${popup.style.height || '-'}`;
		});
	await page.click('#base');
	await settled(page);
	assert.match(await read(), /^fixed \d+(\.\d+)?px - - popup:100%$/);
	await page.getByRole('option', { name: 'Banana' }).click();
	assert.equal(await read(), 'absolute 0px 0 none popup:-');
	await page.click('#base');
	await settled(page);
	assert.match(await read(), /^fixed \d+(\.\d+)?px - - popup:100%$/);
	await page.keyboard.press('Escape');
	assert.equal(await read(), 'absolute 0px 0 none popup:-');
	await page.close();
});

// The trigger takes the press's own focus, as Base UI's does: the browser's focus-visible heuristic then follows the
// visitor's modality (a key shows the ring on the focused option, the pointer never does).
const ring = (page: Page) =>
	page.evaluate(() => {
		const at = document.activeElement;
		return `${at?.matches('[role="option"], button') ? at.textContent?.trim() : at?.getAttribute('data-slot')} ${at?.matches(':focus-visible')}`;
	});

test('a Base UI select opened by a press shows the focus ring once a key is typed on the option it focused', async () => {
	const page = await open(select, ['base-ui/select']);
	await page.locator('#base').click();
	await settled(page);
	assert.equal(await ring(page), 'Apple false');
	await press(page, 'a');
	assert.equal(await ring(page), 'Apple true');
	await page.close();
});

test("a Base UI select opened by a press shows no focus ring as the pointer leaves its options or presses outside", async () => {
	const page = await open(select, ['base-ui/select']);
	await page.locator('#base').click();
	await page.locator('[role="option"]', { hasText: 'Banana' }).hover();
	assert.equal(await ring(page), 'Banana false');
	await page.mouse.move(990, 790, { steps: 3 });
	await settled(page);
	assert.equal(await ring(page), 'select-content false');
	await page.mouse.click(990, 790);
	await page.waitForTimeout(400);
	assert.equal(await ring(page), 'Select a fruit false');
	await page.close();
});

test("choosing a Base UI select option writes the hidden input past the focus guards kept beside its trigger, as Base UI's form value follows the choice", async () => {
	const guards = select.replace('</button><input id="base-ui-x-hidden-input"', '</button><span data-type="outside" aria-hidden="true" tabindex="0" data-base-ui-focus-guard="" hidden data-mm-shown-with="base"></span><span aria-owns="base-popup" hidden data-mm-shown-with="base"></span><input id="base-ui-x-hidden-input"').replace(/data-slot="select-item"><div>(\w+)</g, (_, f: string) => `data-slot="select-item" data-mm-value="${f.toLowerCase()}"><div>${f}<`);
	const page = await open(guards, ['base-ui/select']);
	await withValue(page);
	await page.locator('#base').click();
	await page.locator('[role="option"]', { hasText: 'Banana' }).click();
	await settled(page);
	assert.equal(await selectState(page), 'Banana input=banana');
	await page.close();
});

test('an arrow on an open Base UI select trigger focuses the highlighted option without moving it, else the selected one, as useListNavigation does', async () => {
	const page = await open(select.replace('data-slot="select-item"><div>Banana', 'data-slot="select-item" aria-selected="true"><div>Banana').replace('aria-selected="false" tabindex="-1" data-slot="select-item" aria-selected="true"', 'aria-selected="true" tabindex="-1" data-slot="select-item"'), ['base-ui/select']);
	await page.locator('#base').click();
	await settled(page);
	await page.locator('[role="option"]', { hasText: 'Grapes' }).hover();
	await page.locator('#base').focus();
	await press(page, 'ArrowDown');
	assert.equal(await state(page), 'true focus=Grapes highlighted=Grapes');
	await press(page, 'Escape');
	await page.locator('#base').click();
	await settled(page);
	await page.locator('[role="option"]', { hasText: 'Grapes' }).hover();
	await page.mouse.move(1, 1);
	await page.locator('#base').focus();
	await press(page, 'ArrowUp');
	assert.equal(await state(page), 'true focus=Banana highlighted=Banana');
	await page.close();
});

test('choosing a Base UI select option drops data-placeholder from its trigger and value, and choosing the null item puts it back, as Base UI marks a null value', async () => {
	const placeholder = select.replace('data-slot="select-trigger"><span data-slot="select-value">', 'data-slot="select-trigger" data-placeholder=""><span data-slot="select-value" data-placeholder="">').replace(/data-slot="select-item"><div>(\w+)</g, (_, f: string) => `data-slot="select-item" data-mm-value="${f === 'Apple' ? '' : f.toLowerCase()}"><div>${f}<`);
	const page = await open(placeholder, ['base-ui/select']);
	const marks = () => page.evaluate(() => ['[data-slot="select-trigger"]', '[data-slot="select-value"]'].map((s) => document.querySelector(s)!.hasAttribute('data-placeholder')).join(','));
	await page.locator('#base').click();
	await page.locator('[role="option"]', { hasText: 'Banana' }).click();
	await settled(page);
	assert.equal(await marks(), 'false,false');
	await page.locator('#base').click();
	await page.getByRole('option', { name: 'Apple', exact: true }).click();
	await settled(page);
	assert.equal(await marks(), 'true,true');
	await page.close();
});

test("a Base UI context menu opens on one finger held 500 ms, as ContextMenuTrigger's long press does where no contextmenu event comes (iOS); a tap, or a finger that moves over 10 px first, opens nothing", async () => {
	const page = await open(
		`<main style="padding:20px"><div data-slot="context-menu-trigger" data-mm-key="ctx" style="width:600px;height:300px;border:1px dashed">Long press here</div></main>
		<div data-base-ui-portal hidden data-mm-layer="ctx"><div role="presentation" style="position:absolute;left:0;top:0" data-closed><div tabindex="-1" role="menu" data-slot="context-menu-content" data-closed style="width:200px">${['Back', 'Forward', 'Reload'].map((t) => `<div role="menuitem" tabindex="-1" data-slot="context-menu-item">${t}</div>`).join('')}</div></div></div>`,
		['base-ui/context-menu'],
	);
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
	// The page's own long press is what is under test: the emulated touch fires no contextmenu event of its own.
	await page.evaluate(() => document.addEventListener('contextmenu', (e) => e.stopImmediatePropagation(), true));
	const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 60, y = 60) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
	const shown = () => page.evaluate(() => !document.querySelector<HTMLElement>('[data-mm-layer="ctx"]')!.hidden);
	await touch('touchStart');
	await page.waitForTimeout(150);
	await touch('touchEnd');
	await page.waitForTimeout(500);
	assert.equal(await shown(), false, 'a tap is no long press');
	await touch('touchStart');
	await touch('touchMove', 80, 60);
	await page.waitForTimeout(600);
	await touch('touchEnd');
	assert.equal(await shown(), false, 'a finger that moved 20 px is scrolling');
	await touch('touchStart');
	await touch('touchMove', 65, 64);
	await page.waitForTimeout(600);
	assert.equal(await shown(), true, 'held 500 ms with a few pixels of drift, the menu opens');
	assert.equal(await page.locator('[data-slot="context-menu-trigger"]').getAttribute('data-popup-open'), '');
	await touch('touchEnd');
	await page.close();
});

test("an open Base UI menu or select marks what lies outside it with data-base-ui-inert and hides nothing, as FloatingFocusManager does around a non-modal popup; closed layers are left alone, and closing clears the marks", async () => {
	const region = '<section aria-label="Notifications alt+T" tabindex="-1" aria-live="polite"></section><div data-mm-layer="other" hidden><div role="dialog">Other</div></div>';
	for (const [body, trigger] of [[menu(FRUITS), '#dd'], [select, '#base']] as const) {
		const page = await open(`${body}${region}`, ['base-ui/menu', 'base-ui/select']);
		const marks = () => page.evaluate(() => [...document.body.children].filter((e) => e.localName !== 'script').map((e) => `${e.localName}${e.hasAttribute('data-base-ui-inert') ? ' inert' : ''}${e.hasAttribute('aria-hidden') ? ' hidden-from-at' : ''}`).join(', '));
		const before = await marks();
		await page.click(trigger);
		await settled(page);
		assert.equal(await marks(), 'main inert, div, section inert, div', `${trigger}: the page and the live region are marked, the open portal and the closed layer are not`);
		await page.keyboard.press('Escape');
		await page.waitForTimeout(300);
		assert.equal(await marks(), before, `${trigger}: closing clears the marks`);
		await page.close();
	}
});

test("a Base UI select opened by a tap is placed on its positioner's side, not over the trigger, as SelectPositioner turns alignItemWithTrigger off for touch; opened by mouse afterwards it aligns over the trigger again", async () => {
	const page = await open(select.replace('data-side="none" data-align="center" role="presentation"', 'data-side="none" data-align="center" data-mm-side="bottom" data-mm-align="center" role="presentation"'), ['base-ui/select'], {}, FLOATING_STUB, true);
	const sides = () => page.evaluate(() => [...document.querySelectorAll('[data-mm-layer="base"] [data-side]')].map((e) => e.getAttribute('data-side')).join(','));
	await page.tap('#base');
	await settled(page);
	assert.equal(await page.locator('#base').getAttribute('aria-expanded'), 'true');
	assert.equal(await page.evaluate(() => (window as unknown as { asked?: string }).asked), 'bottom', 'placed below its trigger');
	assert.equal(await sides(), 'bottom,bottom', 'the side it is placed on is rendered');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	assert.equal(await sides(), 'none,none', 'closed, it is set to align over the trigger again');
	await page.click('#base');
	await settled(page);
	assert.equal(await page.locator('#base').getAttribute('aria-expanded'), 'true');
	assert.equal(await sides(), 'none,none', 'opened by mouse, it aligns over the trigger');
	await page.close();
});
