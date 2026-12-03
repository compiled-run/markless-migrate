// The Radix menu ports on menus convert wrote where the old page mounted them (not portaled): a menubar's menu inside
// the bar, a submenu inside its menu's content, and a menu the old page opened with modal={false}.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import ts from 'typescript';
import { registryModule } from '../src/convert/parts.ts';

const PARTS = join(import.meta.dirname, '..', 'parts');
const FLOATING_STUB = `export const computePosition = async (anchor, floating, o) => { const r = anchor.getBoundingClientRect(); const right = o.placement.startsWith('right'); return { x: right ? r.right : r.left, y: right ? r.top : r.bottom, placement: o.placement, middlewareData: {} }; };
export const autoUpdate = () => () => {};
export const arrow = () => ({}), flip = () => ({}), hide = () => ({}), limitShift = () => ({}), offset = () => ({}), shift = () => ({}), size = () => ({});`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser.close());

async function open(body: string, ports: readonly string[]): Promise<Page> {
	const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
	const registry = registryModule(ports, '.');
	await page.route('http://parts.test/**', async (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><script type="importmap">{"imports":{"@floating-ui/dom":"/floating.js"}}</script><style>*{box-sizing:border-box}body{margin:0;font:16px sans-serif}[hidden]{display:none!important}[role=menuitem]{height:30px}[role=menu]{padding:20px;width:240px}</style></head><body>${body}<script type="module">import { behave, listen } from '/parts/registry.ts'; listen(); for (const type of ['click', 'keydown', 'contextmenu', 'pointerover', 'pointerout', 'pointerdown', 'focusin', 'focusout']) document.body.addEventListener(type, behave, true); window.ready = true;</script></body></html>` });
		if (path === '/floating.js') return route.fulfill({ contentType: 'text/javascript', body: FLOATING_STUB });
		const text = path === '/parts/registry.ts' ? registry : await readFile(join(PARTS, path.replace(/^\/parts\//, '')), 'utf8');
		return route.fulfill({ contentType: 'text/javascript', body: ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText });
	});
	await page.goto('http://parts.test/');
	await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
	return page;
}

const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => setTimeout(() => setTimeout(done))));
const focused = (page: Page) => page.evaluate(() => (document.activeElement?.getAttribute('role') === 'menu' ? 'content' : (document.activeElement?.textContent?.trim() ?? '')));
async function press(page: Page, key: string): Promise<void> {
	await page.keyboard.down(key);
	await page.waitForTimeout(40);
	await page.keyboard.up(key);
	await settled(page);
}

const item = (text: string) => `<div role="menuitem" tabindex="-1">${text}</div>`;
const sub = (id: string, text: string, items: readonly string[]) =>
	`<div role="menuitem" id="${id}" aria-haspopup="menu" aria-expanded="false" aria-controls="${id}-content" data-state="closed" tabindex="-1">${text}</div><div data-mm-layer="${id}" hidden data-radix-popper-content-wrapper><div role="menu" id="${id}-content" aria-labelledby="${id}" data-state="closed" tabindex="-1" data-radix-menu-content="" data-side="right" data-align="start">${items.map(item).join('')}</div></div>`;

// File's menu holds a submenu; each menu's wrapper follows its trigger inside the bar, as Radix mounts Menubar.Content without a portal.
const MENUS: Record<string, string> = { File: item('New Tab') + sub('share', 'Share', ['Email', 'Messages']) + item('Print'), Edit: item('Undo') + item('Redo'), View: item('Reload') };
const menubar = `<main style="padding:40px"><div role="menubar" data-slot="menubar" tabindex="0" style="display:flex;gap:8px">${Object.entries(MENUS)
	.map(([m, inner]) => `<button type="button" role="menuitem" id="t-${m}" aria-haspopup="menu" aria-expanded="false" data-state="closed" data-slot="menubar-trigger" tabindex="-1">${m}</button><div data-mm-layer="t-${m}" hidden data-radix-popper-content-wrapper><div data-slot="menubar-content" role="menu" id="c-${m}" aria-labelledby="t-${m}" data-state="closed" tabindex="-1" data-radix-menu-content="">${inner}</div></div>`)
	.join('')}</div></main>`;

test("Radix Menubar with its menus written inside the bar: only the bar's own items are triggers, so the arrows rove File, Edit, View and a sub-trigger in a menu opens its submenu", async () => {
	const page = await open(menubar, ['radix/dropdown-menu']);
	await page.locator('#t-File').focus();
	await press(page, 'ArrowRight');
	assert.equal(await focused(page), 'Edit');
	await press(page, 'ArrowRight');
	await press(page, 'ArrowRight');
	assert.equal(await focused(page), 'File');
	assert.deepEqual(await page.locator('[role="menubar"] [tabindex="0"]').evaluateAll((els) => els.map((e) => e.textContent)), ['File']);
	await press(page, 'Enter');
	assert.equal(await page.locator('#t-File').getAttribute('aria-expanded'), 'true');
	assert.equal(await focused(page), 'New Tab');
	await press(page, 'ArrowDown');
	assert.equal(await focused(page), 'Share');
	await press(page, 'ArrowRight');
	assert.equal(await page.locator('#share').getAttribute('aria-expanded'), 'true');
	assert.equal(await page.locator('#t-Edit').getAttribute('aria-expanded'), 'false');
	assert.equal(await focused(page), 'Email');
	// In the open submenu the arrows move among its own items.
	await press(page, 'ArrowDown');
	assert.equal(await focused(page), 'Messages');
	await press(page, 'ArrowLeft');
	assert.equal(await page.locator('#share').getAttribute('aria-expanded'), 'false');
	assert.equal(await focused(page), 'Share');
	await press(page, 'ArrowRight');
	await press(page, 'ArrowLeft');
	await press(page, 'ArrowDown');
	assert.equal(await focused(page), 'Print');
	// Off the submenu, a side arrow in the menu opens the neighbouring menu of the bar.
	await press(page, 'ArrowRight');
	assert.equal(await page.locator('#t-Edit').getAttribute('aria-expanded'), 'true');
	assert.equal(await page.locator('#t-File').getAttribute('aria-expanded'), 'false');
	await page.close();
});

const dropdown = (attrs = '') => `<main><button type="button" style="position:fixed;left:20px;top:20px" id="menu" aria-haspopup="menu" aria-expanded="false" data-state="closed" data-slot="dropdown-menu-trigger">Open</button>
<div data-mm-layer="menu" hidden data-radix-popper-content-wrapper style="position:fixed;left:40px;top:100px"><div data-slot="dropdown-menu-content" role="menu" id="menu-content" aria-labelledby="menu" data-state="closed" tabindex="-1" data-radix-menu-content=""${attrs}>${item('Team') + sub('invite', 'Invite users', ['Email', 'Message', 'Wiki']) + item('New Team')}</div></div></main><p>Outside</p>`;

test("Radix DropdownMenu with a submenu written inside its content: the menu's arrows and typeahead reach only its own items, never the hidden submenu's", async () => {
	const page = await open(dropdown(), ['radix/dropdown-menu']);
	await page.getByText('Open').click();
	await settled(page);
	await press(page, 'ArrowUp');
	assert.equal(await focused(page), 'New Team');
	await press(page, 'ArrowUp');
	assert.equal(await focused(page), 'Invite users');
	await press(page, 'ArrowUp');
	await press(page, 'End');
	assert.equal(await focused(page), 'New Team');
	await press(page, 'Home');
	await press(page, 'w');
	assert.equal(await focused(page), 'Team', 'Wiki is the hidden submenu’s');
	await press(page, 'ArrowDown');
	await press(page, 'Enter');
	assert.equal(await page.locator('#invite').getAttribute('aria-expanded'), 'true');
	assert.equal(await focused(page), 'Email');
	await press(page, 'End');
	assert.equal(await focused(page), 'Wiki');
	await page.close();
});

test('Radix DropdownMenu with a submenu written inside its content: a mouse press on a submenu item keeps the submenu open, so the click lands on the item and closes the whole menu', async () => {
	const page = await open(dropdown(), ['radix/dropdown-menu']);
	await page.evaluate(() => document.addEventListener('click', (e) => ((window as unknown as { chosen?: string }).chosen = (e.target as Element).textContent ?? '')));
	await page.getByText('Open').click();
	await settled(page);
	const trigger = (await page.getByText('Invite users').boundingBox())!;
	await page.mouse.move(trigger.x + 10, trigger.y + trigger.height / 2, { steps: 2 });
	await page.waitForTimeout(150);
	assert.equal(await page.locator('#invite').getAttribute('aria-expanded'), 'true');
	// Straight onto the item, as the pointer grace area allows: the stub's placement leaves no path that avoids the menu's other items.
	const box = (await page.getByText('Message', { exact: true }).boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await settled(page);
	await page.mouse.down();
	await settled(page);
	assert.equal(await page.locator('#invite').getAttribute('aria-expanded'), 'true', 'the press leaves the submenu open');
	await page.mouse.up();
	await settled(page);
	assert.equal(await page.evaluate(() => (window as unknown as { chosen?: string }).chosen), 'Message');
	assert.equal(await page.locator('#menu').getAttribute('aria-expanded'), 'false');
	assert.equal(await page.locator('#invite-content').isVisible(), false);
	await page.close();
});

const modality = (page: Page) => page.evaluate(() => ({ pointerEvents: document.body.style.pointerEvents, hidden: document.querySelector('p')!.getAttribute('aria-hidden') }));

test('Radix DropdownMenu opens modal by default, and not modal when convert saw the old page open it so (data-mm-modal="false")', async () => {
	const page = await open(dropdown(), ['radix/dropdown-menu']);
	await page.getByText('Open').click();
	await settled(page);
	assert.deepEqual(await modality(page), { pointerEvents: 'none', hidden: 'true' });
	await page.close();
	const free = await open(dropdown(' data-mm-modal="false"'), ['radix/dropdown-menu']);
	await free.getByText('Open').click();
	await settled(free);
	assert.equal(await free.locator('#menu').getAttribute('aria-expanded'), 'true');
	assert.deepEqual(await modality(free), { pointerEvents: '', hidden: null });
	await free.close();
});

const contextMenu = (attrs = '') => `<main><div data-slot="context-menu-trigger" data-state="closed" id="area" style="width:300px;height:200px">Right click</div>
<div data-mm-layer="area" hidden data-radix-popper-content-wrapper><div role="menu" id="area-content" data-state="closed" tabindex="-1" data-radix-menu-content=""${attrs}>${item('Back') + item('Reload')}</div></div></main><p>Outside</p>`;

test('Radix ContextMenu opens modal by default, and not modal on data-mm-modal="false"', async () => {
	const page = await open(contextMenu(), ['radix/context-menu', 'radix/dropdown-menu']);
	await page.getByText('Right click').click({ button: 'right' });
	await settled(page);
	assert.deepEqual(await modality(page), { pointerEvents: 'none', hidden: 'true' });
	await page.close();
	const free = await open(contextMenu(' data-mm-modal="false"'), ['radix/context-menu', 'radix/dropdown-menu']);
	await free.getByText('Right click').click({ button: 'right' });
	await settled(free);
	assert.equal(await free.locator('#area').getAttribute('data-state'), 'open');
	assert.deepEqual(await modality(free), { pointerEvents: '', hidden: null });
	await free.close();
});
