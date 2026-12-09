// The Base UI Dialog, Drawer and Popover ports on markup as convert renders it, driven through parts/index.ts in a real
// browser, against what @base-ui/react 1.6 does.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import ts from 'typescript';
import { registryModule } from '../src/convert/parts.ts';

const PARTS = join(import.meta.dirname, '..', 'parts');
const FLOATING_STUB = `export const computePosition = async () => ({ x: 0, y: 0, placement: 'bottom', middlewareData: {} });
export const autoUpdate = () => () => {};
export const arrow = () => ({}), flip = () => ({}), hide = () => ({}), limitShift = () => ({}), offset = () => ({}), shift = () => ({}), size = () => ({});`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser.close());

// The registry is convert's: the ports in module order.
async function open(body: string, ports: readonly string[], hasTouch = false): Promise<Page> {
	const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, ...(hasTouch ? { hasTouch } : {}) });
	const registry = registryModule(ports, '.');
	await page.route('http://parts.test/**', async (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><script type="importmap">{"imports":{"@floating-ui/dom":"/floating.js","@markless/router":"/router.js"}}</script><style>*{box-sizing:border-box}body{margin:0;font:16px sans-serif}[hidden]{display:none!important}[role=option]{height:30px}</style></head><body>${body}<script type="module">import { behave, listen } from '/parts/registry.ts'; listen(); for (const type of ['click', 'keydown', 'pointerover', 'pointerout', 'pointerdown', 'focusin', 'focusout', 'input']) document.body.addEventListener(type, behave, true); window.ready = true;</script></body></html>` });
		if (path === '/floating.js') return route.fulfill({ contentType: 'text/javascript', body: FLOATING_STUB });
		if (path === '/router.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const navigate = async () => {};' });
		// What choosing each option did on the old page, which convert writes beside the ports (cmdk reads it).
		if (path === '/parts/choices.ts') return route.fulfill({ contentType: 'text/javascript', body: 'export const CHOICES = {};' });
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
const focused = (page: Page) => page.evaluate(() => (document.activeElement === document.body ? 'body' : (document.activeElement?.getAttribute('data-slot') ?? document.activeElement?.tagName.toLowerCase())));
// useScrollLock takes the lock from a timer; where scrollbars take no room it only stops the body scrolling.
const pageState = async (page: Page) => {
	await settled(page);
	return page.evaluate(() => ({ hidden: document.querySelector('main')!.getAttribute('aria-hidden'), gutter: document.documentElement.style.scrollbarGutter, overflow: document.body.style.overflowY }));
};
const locked = async (page: Page) => ({ hidden: 'true', gutter: (await page.evaluate(() => innerWidth - document.documentElement.clientWidth)) > 0 ? 'stable' : '', overflow: 'hidden' });

// DialogPortal's InternalBackdrop, rendered only for a modal dialog or drawer.
const INTERNAL_BACKDROP = '<div role="presentation" data-base-ui-inert aria-hidden="true" style="position:fixed;inset:0;user-select:none"></div>';

test('Base UI Popover: its trigger has Dialog.Trigger\'s markup, yet it opens as a popover, ahead of the dialog port in the registry', async () => {
	const page = await open(
		`<main style="height:3000px;padding-top:200px"><button type="button" data-slot="button" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" data-mm-key="p:1">Open Popover</button><button type="button" data-slot="dialog-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="dlg">Open Dialog</button></main>
		<div data-base-ui-portal hidden data-mm-layer="p:1"><div data-side="bottom" data-align="center" role="presentation" data-closed><div role="dialog" tabindex="-1" data-slot="popover-content" data-side="bottom" data-closed><button type="button">Inside</button></div></div></div>
		<div data-base-ui-portal hidden data-mm-layer="dlg">${INTERNAL_BACKDROP}<div data-slot="dialog-overlay"></div><div role="dialog" data-slot="sheet-content" data-side="right" data-closed tabindex="-1" style="position:relative;z-index:1"><button data-slot="dialog-close">Close</button></div></div>`,
		['base-ui/dialog', 'base-ui/popover'],
	);
	await page.getByText('Open Popover').click();
	assert.equal(await page.locator('[data-slot="popover-content"]').getAttribute('data-open'), '');
	assert.equal(await page.getByText('Open Popover').getAttribute('aria-expanded'), 'true');
	assert.deepEqual(await pageState(page), { hidden: null, gutter: '', overflow: '' }, 'a popover leaves the page as it is');
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Inside', 'focus moves to its first tabbable element');
	await page.getByText('Open Popover').click();
	assert.equal(await page.getByText('Open Popover').getAttribute('aria-expanded'), 'false', 'a second press closes it');

	await page.getByText('Open Dialog').click();
	assert.equal(await focused(page), 'dialog-close', "a sheet, whose popup carries data-side, is still a dialog: it focuses its first tabbable element");
	assert.deepEqual(await pageState(page), await locked(page));
	await page.close();
});

// `kept`: the root's disablePointerDismissal, as convert reads it off the instance onto its trigger.
const drawer = (modal: boolean, kept = false) => `<main style="height:3000px"><button type="button" data-slot="drawer-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="dr"${kept ? ' data-mm-disable-pointer-dismissal="true"' : ''}>Open Drawer</button><button type="button">After</button></main>
	<div data-base-ui-portal hidden data-mm-layer="dr">${modal ? `${INTERNAL_BACKDROP}<div role="presentation" data-slot="drawer-overlay" aria-hidden="true" data-base-ui-inert data-closed></div>` : ''}<div role="presentation" data-slot="drawer-viewport" data-closed><div role="dialog" tabindex="-1" data-base-ui-focusable data-slot="drawer-popup" data-swipe-direction="right" data-closed><button type="button">First</button><button data-slot="drawer-close" type="button">Close</button></div></div></div>`;

test('Base UI Drawer: the popup itself takes focus; a modal one hides and locks the page and keeps Tab inside', async () => {
	const page = await open(drawer(true), ['base-ui/dialog']);
	await page.getByText('Open Drawer').click();
	assert.equal(await focused(page), 'drawer-popup');
	assert.deepEqual(await pageState(page), await locked(page));
	await page.getByText('Close').focus();
	await press(page, 'Tab');
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'First', 'Tab wraps inside');
	await page.close();
});

test('Base UI Drawer with modal={false} and disablePointerDismissal: no internal backdrop, so the page stays live and scrolls, Tab leaves the popup through its portal\'s focus guards and it stays open, its trigger toggles it', async () => {
	const page = await open(drawer(false, true), ['base-ui/dialog']);
	await page.getByText('Open Drawer').click();
	assert.equal(await focused(page), 'drawer-popup');
	assert.deepEqual(await pageState(page), { hidden: null, gutter: '', overflow: '' });
	await page.getByText('Close').focus();
	await press(page, 'Tab');
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'After', 'Tab past the last element goes to what follows the trigger');
	await page.getByText('First').focus();
	await page.keyboard.press('Shift+Tab');
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Open Drawer', 'Shift+Tab past the first goes back to the trigger');
	await page.getByText('Open Drawer').click();
	assert.equal(await page.getByText('Open Drawer').getAttribute('aria-expanded'), 'false', 'a press on its trigger closes it');
	await page.close();
});


const popover = `<main style="padding-top:200px"><button type="button" data-slot="popover-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="pop">Open</button><button type="button">After</button></main>
	<div data-base-ui-portal hidden data-mm-layer="pop"><div data-side="bottom" data-align="center" role="presentation" data-closed><span data-type="inside" aria-hidden="true" tabindex="0" data-base-ui-focus-guard></span><div role="dialog" tabindex="-1" data-slot="popover-content" data-closed><input aria-label="Width"><button type="button">Save</button></div></div></div>`;

test('Base UI Popover: Tab past its last control closes it with focus after the trigger; Shift+Tab past its first goes back to the trigger, still open', async () => {
	const page = await open(popover, ['base-ui/popover']);
	const expanded = () => page.locator('#pop').getAttribute('aria-expanded');
	await page.locator('#pop').click();
	assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Width');
	await page.keyboard.press('Shift+Tab');
	assert.deepEqual([await page.evaluate(() => document.activeElement?.id), await expanded()], ['pop', 'true']);
	await page.getByLabel('Width').focus();
	await press(page, 'Tab');
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Save');
	await press(page, 'Tab');
	assert.deepEqual([await page.evaluate(() => document.activeElement?.textContent), await expanded()], ['After', 'false']);
	await page.close();
});

test('Base UI Popover: Tab out of it skips a disabled control after the trigger, even one given tabindex, as tabbable does (a carousel at its first slide)', async () => {
	const page = await open(popover.replace('<button type="button">After</button>', '<button type="button" tabindex="0" disabled data-disabled="">Previous</button><button type="button" tabindex="0">Next</button>'), ['base-ui/popover']);
	await page.locator('#pop').click();
	await page.getByText('Save').focus();
	await press(page, 'Tab');
	assert.deepEqual([await page.evaluate(() => document.activeElement?.textContent), await page.locator('#pop').getAttribute('aria-expanded')], ['Next', 'false']);
	await page.close();
});

test('Base UI Dialog: a scroll container with nothing focusable in it is a Tab stop inside the trap, but its guards wrap to the tabbable content\'s ends', async () => {
	const page = await open(
		`<main><button type="button" data-slot="sheet-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="sh">Open</button></main>
		<div data-base-ui-portal hidden data-mm-layer="sh">${INTERNAL_BACKDROP}<div role="dialog" tabindex="-1" data-slot="sheet-content" style="position:relative;z-index:1"><div id="scroller" style="height:50px;overflow-y:auto"><p style="height:400px">Lorem ipsum</p></div><button type="button">First</button><button type="button">Last</button></div></div>`,
		['base-ui/dialog'],
	);
	await page.getByText('Open').click();
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'First');
	await page.keyboard.press('Shift+Tab');
	assert.equal(await page.evaluate(() => document.activeElement?.id), 'scroller', 'Shift+Tab from the first control reaches the scroller before it');
	await page.getByText('Last').focus();
	await page.keyboard.press('Tab');
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'First', 'Tab from the last wraps to the first control, not the scroller');
	await page.keyboard.press('Shift+Tab');
	await page.keyboard.press('Shift+Tab');
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Last', 'Shift+Tab from the scroller wraps to the last control');
	await page.close();
});

test('Base UI Popover with nothing tabbable in it: opened, its popup takes focus, and Tab closes it with focus after the trigger', async () => {
	const page = await open(popover.replace('<input aria-label="Width"><button type="button">Save</button>', '<p>I used AI to translate this text.</p>'), ['base-ui/popover']);
	await page.locator('#pop').focus();
	await press(page, 'Enter');
	assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-slot')), 'popover-content');
	await press(page, 'Tab');
	assert.deepEqual([await page.evaluate(() => document.activeElement?.textContent), await page.locator('#pop').getAttribute('aria-expanded')], ['After', 'false']);
	await page.close();
});

test('Base UI Drawer with modal={false}: Tab out of it closes it (closeOnFocusOut) with focus where Tab went, and so does a press outside', async () => {
	const page = await open(drawer(false), ['base-ui/dialog']);
	const expanded = () => page.getByText('Open Drawer').getAttribute('aria-expanded');
	await page.getByText('Open Drawer').click();
	await page.getByText('Close').focus();
	await press(page, 'Tab');
	assert.deepEqual([await page.evaluate(() => document.activeElement?.textContent), await expanded()], ['After', 'false']);
	await page.getByText('Open Drawer').click();
	await settled(page);
	await page.mouse.click(500, 700);
	assert.equal(await expanded(), 'false');
	await page.close();
});

test('Base UI Drawer with disablePointerDismissal: a press outside leaves it open, modal or not', async () => {
	for (const modal of [false, true]) {
		const page = await open(drawer(modal, true), ['base-ui/dialog']);
		await page.getByText('Open Drawer').click();
		await settled(page);
		await page.mouse.click(5, 700);
		await settled(page);
		assert.equal(await page.getByText('Open Drawer').getAttribute('aria-expanded'), 'true', modal ? 'modal' : 'not modal');
		await page.close();
	}
});

// shadcn's /create welcome dialog: open when the page loads, so the page came with markOthers' marks on everything else.
const shownAtLoad = `<main aria-hidden="true" data-base-ui-inert="" style="height:3000px"><button type="button">Behind</button></main>
	<div data-base-ui-portal>${INTERNAL_BACKDROP}<div data-open role="presentation" data-slot="dialog-overlay" aria-hidden="true" data-base-ui-inert=""></div><div data-open role="dialog" tabindex="-1" data-base-ui-focusable data-slot="dialog-content" style="position:relative;z-index:1"><p>Build your own</p><button type="button" data-slot="dialog-close">Get Started</button></div></div>`;
const shownState = (page: Page) => page.evaluate(() => `open=${!document.querySelector<HTMLElement>('[data-base-ui-portal]')!.hidden && document.querySelector('[role=dialog]')!.hasAttribute('data-open')} main-hidden=${document.querySelector('main')!.getAttribute('aria-hidden')}`);

test('a Base UI dialog the page shows open at load closes from its Close part, Escape or its backdrop, and the page behind is shown again', async () => {
	for (const how of ['close', 'escape', 'backdrop'] as const) {
		const page = await open(shownAtLoad, ['base-ui/dialog']);
		assert.equal(await shownState(page), 'open=true main-hidden=true');
		if (how === 'close') await page.getByText('Get Started').click();
		else if (how === 'escape') await press(page, 'Escape');
		else await page.mouse.click(5, 5);
		await page.waitForTimeout(100);
		assert.equal(await shownState(page), 'open=false main-hidden=null', how);
		await page.close();
	}
});

// The page as the capture saw it with the welcome dialog open: Base UI's scroll lock had hidden the body's overflow.
const lockedAtLoad = `<script>document.body.style.overflow = 'hidden';</script>${shownAtLoad}`;
const bodyOverflow = (page: Page) => page.evaluate(() => `${document.body.style.overflow || '(none)'} ${getComputedStyle(document.body).overflowY}`);

test('a Base UI dialog the page shows open at load gives the page its scroll back when it closes, though the page came with its lock on', async () => {
	for (const how of ['close', 'escape'] as const) {
		const page = await open(lockedAtLoad, ['base-ui/dialog']);
		await page.waitForTimeout(100);
		assert.equal(await bodyOverflow(page), 'hidden hidden', 'locked while it is open');
		if (how === 'close') await page.getByText('Get Started').click();
		else await press(page, 'Escape');
		await page.waitForTimeout(100);
		assert.equal(await shownState(page), 'open=false main-hidden=null', how);
		assert.equal(await bodyOverflow(page), '(none) visible', how);
		await page.close();
	}
});

test("seeded: a page whose own body hides its overflow keeps it after a Base UI dialog opened from its trigger closes", async () => {
	const page = await open(
		`<script>document.body.style.overflow = 'hidden';</script><main><button type="button" data-slot="dialog-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="t">Open</button></main><div data-base-ui-portal hidden data-mm-layer="t">${INTERNAL_BACKDROP}<div data-slot="dialog-overlay"></div><div role="dialog" data-slot="dialog-content" data-closed tabindex="-1" style="position:relative;z-index:1"><button data-slot="dialog-close">Close</button></div></div>`,
		['base-ui/dialog'],
	);
	await page.getByText('Open', { exact: true }).click();
	await page.waitForTimeout(100);
	assert.equal(await page.locator('[role=dialog]').getAttribute('data-open'), '', 'it opened');
	await page.getByText('Close', { exact: true }).click();
	await page.waitForTimeout(100);
	assert.equal(await bodyOverflow(page), 'hidden hidden');
	await page.close();
});

test('a Base UI dialog the page shows open at load that a state kept from an earlier visit hides is not taken as open: the page behind is left as its state renders it and keeps focus', async () => {
	const hidden = `<style>html[data-mm-done] [data-mm-unless~="done"] { display: none !important; }</style>${shownAtLoad.replace('<div data-base-ui-portal>', '<div data-base-ui-portal data-mm-unless="done">')}`;
	// The layout's marks are bound to the kept state, so with it on the page renders them gone; the part puts none back.
	const kept = await open(`<script>document.documentElement.setAttribute('data-mm-done', '')</script>${hidden.replace('<main aria-hidden="true" data-base-ui-inert=""', '<main')}`, ['base-ui/dialog']);
	await kept.waitForTimeout(100);
	assert.equal(await kept.evaluate(() => `main-hidden=${document.querySelector('main')!.getAttribute('aria-hidden')} inert=${document.querySelectorAll('main[data-base-ui-inert]').length}`), 'main-hidden=null inert=0');
	await kept.getByText('Behind').focus();
	await press(kept, 'Tab');
	assert.notEqual(await kept.evaluate(() => document.activeElement?.textContent), 'Get Started', 'Tab is not kept inside a dialog no one sees');
	await kept.close();
	// Not kept, it is the open dialog it was.
	const fresh = await open(hidden, ['base-ui/dialog']);
	await press(fresh, 'Escape');
	await fresh.waitForTimeout(100);
	assert.equal(await shownState(fresh), 'open=false main-hidden=null');
	await fresh.close();
});

test("a plain button a page opens a Radix dialog from is left to the Radix port when the Base UI one has no portal for it (the radix Command page's Open Menu)", async () => {
	const page = await open(
		`<main><button data-slot="button" type="button" data-mm-key="p:1.2">Open Menu</button></main><div data-mm-layer="p:1.2" hidden data-slot="dialog-overlay" data-state="closed"></div><div data-mm-layer="p:1.2" hidden role="dialog" data-slot="dialog-content" data-state="closed"><button>Inside</button></div>`,
		['base-ui/dialog', 'radix/dialog'],
	);
	await page.getByText('Open Menu').click();
	await page.waitForTimeout(100);
	assert.equal(await page.locator('[role="dialog"]').getAttribute('data-state'), 'open');
	await page.close();
});

test("a cmdk command in a Base UI dialog is cmdk's: the pointer selects its items and the select port leaves them alone", async () => {
	const item = (v: string) => `<div cmdk-item="" role="option" aria-disabled="false" aria-selected="false" data-selected="false" data-value="${v}">${v}</div>`;
	const page = await open(
		`<main><button type="button" data-slot="dialog-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="cmd">Open Menu</button></main>
		<div data-base-ui-portal hidden data-mm-layer="cmd">${INTERNAL_BACKDROP}<div role="dialog" data-slot="dialog-content" data-closed tabindex="-1" style="position:relative;z-index:1"><div cmdk-root="" tabindex="-1"><input cmdk-input="" role="combobox" type="text" value=""><div cmdk-list="" role="listbox"><div cmdk-list-sizer=""><div cmdk-group="" role="presentation"><div cmdk-group-items="" role="group">${item('Calendar')}${item('Search Emoji')}${item('Settings')}</div></div></div></div></div></div></div>`,
		['base-ui/dialog', 'base-ui/select', 'cmdk'],
	);
	await page.getByText('Open Menu').click();
	await page.getByText('Settings').hover();
	await settled(page);
	assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[cmdk-item]')].map((i) => `${i.getAttribute('data-value')}:${i.getAttribute('data-selected')}:${i.hasAttribute('data-highlighted')}`)), ['Calendar:false:false', 'Search Emoji:false:false', 'Settings:true:false']);
	await page.close();
});

// shadcn's home page: the layout's main holds a JSON-LD script, and the page has a sonner and a Base UI toast live region.
test("a modal Base UI alert dialog hides the page as floating-ui's markOthers does: a script inside keeps nothing shown, live regions stay announced but carry its marker", async () => {
	const page = await open(
		`<div id="layout"><header><button type="button">Docs</button></header><main><div><script type="application/ld+json">{}</script><button type="button" data-slot="alert-dialog-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="ad">Alert Dialog</button></div></main></div>
		<section id="sonner" aria-label="Notifications alt+T" tabindex="-1" aria-live="polite"></section><script>void 0</script>
		<div id="toasts"><div id="viewport" role="region" aria-live="polite" aria-label="Notifications" data-slot="toast-viewport"></div></div>
		<div data-base-ui-portal hidden data-mm-layer="ad">${INTERNAL_BACKDROP}<div data-slot="alert-dialog-overlay" aria-hidden="true" data-base-ui-inert data-closed></div><div role="alertdialog" tabindex="-1" data-slot="alert-dialog-content" data-closed style="position:relative;z-index:1"><button data-slot="alert-dialog-cancel" type="button">Don't allow</button><button type="button">Allow</button></div></div>`,
		['base-ui/dialog'],
	);
	const marks = () => page.evaluate(() => ['#layout', '#sonner', '#toasts', '#viewport', 'body > script:not([type=module])', 'main script'].map((s) => { const e = document.querySelector(s)!; return `${s}:${e.getAttribute('aria-hidden') ?? '-'}:${e.hasAttribute('data-base-ui-inert') ? 'inert' : '-'}`; }));
	await page.getByText('Alert Dialog').click();
	await settled(page);
	assert.deepEqual(await marks(), ['#layout:true:inert', '#sonner:-:inert', '#toasts:-:inert', '#viewport:-:-', 'body > script:not([type=module]):-:-', 'main script:-:-']);
	await page.getByText("Don't allow").click();
	await settled(page);
	assert.deepEqual(await marks(), ['#layout:-:-', '#sonner:-:-', '#toasts:-:-', '#viewport:-:-', 'body > script:not([type=module]):-:-', 'main script:-:-']);
	await page.close();
});

test('opening a modal Base UI alert dialog reads layout once: the initial-focus read and the focus move come after all its writes, so only the focus move restyles again', async () => {
	const page = await open(
		`<style>[data-slot="alert-dialog-overlay"][data-open]{opacity:.5}[data-base-ui-inert]:not([role]){pointer-events:none}</style><main><button type="button" data-slot="alert-dialog-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="ad">Alert Dialog</button></main>
		<div data-base-ui-portal hidden data-mm-layer="ad">${INTERNAL_BACKDROP}<div data-slot="alert-dialog-overlay" aria-hidden="true" data-base-ui-inert data-closed style="position:fixed;inset:0;z-index:50"></div><div role="alertdialog" tabindex="-1" data-slot="alert-dialog-content" data-closed style="position:fixed;z-index:50"><button data-slot="alert-dialog-cancel" type="button">Cancel</button><button type="button">Continue</button></div></div>`,
		['base-ui/dialog'],
	);
	await settled(page);
	const cdp = await page.context().newCDPSession(page);
	const events: { name: string; ph: string; args?: { beginData?: { stackTrace?: { functionName: string; url: string }[] } } }[] = [];
	cdp.on('Tracing.dataCollected', (e) => events.push(...(e.value as unknown as typeof events)));
	const complete = new Promise<void>((done) => cdp.once('Tracing.tracingComplete', () => done()));
	await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline.stack', transferMode: 'ReportEvents' });
	await page.getByText('Alert Dialog').click();
	await settled(page);
	await cdp.send('Tracing.end');
	await complete;
	// A recalculation a script forced carries its stack: the part's reads, and the focus move's own (it restyles what focus changed).
	const forced = events.filter((e) => e.name === 'UpdateLayoutTree' && e.args?.beginData?.stackTrace?.some((f) => f.url.includes('/parts/'))).map((e) => e.args!.beginData!.stackTrace!.map((f) => f.functionName));
	const reads = forced.filter((stack) => stack.includes('raiseOver') || stack.includes('tabbables'));
	assert.equal(reads.length, 1, JSON.stringify(forced));
	assert.equal(forced.length, 2, `nothing written between the read and the focus move: ${JSON.stringify(forced)}`);
	assert.equal(await focused(page), 'alert-dialog-cancel');
	await page.close();
});

const baseDialog = (key: string, inside: string) => `<div data-base-ui-portal hidden data-mm-layer="${key}">${INTERNAL_BACKDROP}<div data-slot="dialog-overlay" data-closed></div><div role="dialog" id="${key}-popup" tabindex="-1" data-slot="dialog-content" data-closed style="position:relative;z-index:1">${inside}</div></div>`;

test('a modal Base UI dialog opened from inside another: Escape closes only the top one and the page stays hidden and locked; closing the outer one shows and unlocks the page, focus back on its trigger', async () => {
	const outer = `<button type="button" data-slot="button">First</button><button type="button" data-slot="dialog-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="inner">Open Inner</button>`;
	const page = await open(
		`<main style="height:3000px"><button type="button" data-slot="dialog-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="outer">Open Outer</button></main>${baseDialog('outer', outer)}${baseDialog('inner', '<button type="button" data-slot="button">Inner First</button>')}`,
		['base-ui/dialog'],
	);
	const open_ = (key: string) => page.evaluate((key) => document.getElementById(`${key}-popup`)!.hasAttribute('data-open'), key);
	await page.getByText('Open Outer').click();
	await settled(page);
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'First');
	assert.deepEqual(await pageState(page), await locked(page));
	await page.getByText('Open Inner').click();
	await settled(page);
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Inner First');
	await press(page, 'Escape');
	await page.waitForTimeout(100);
	assert.deepEqual([await open_('inner'), await open_('outer')], [false, true]);
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Open Inner');
	assert.deepEqual(await pageState(page), await locked(page));
	await press(page, 'Escape');
	await page.waitForTimeout(100);
	assert.equal(await open_('outer'), false);
	assert.deepEqual(await pageState(page), { hidden: null, gutter: '', overflow: '' });
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Open Outer');
	await page.close();
});

test("a dialog a site component opens from a plain button (Base UI's open prop, no Dialog.Trigger) leaves that button's attributes alone, open, closed and after Escape, and focus goes back to it", async () => {
	const page = await open(
		`<main><button type="button" tabindex="0" data-slot="button" id="add">Add</button></main><div id="rendered" data-base-ui-portal data-slot="dialog-portal" hidden>${INTERNAL_BACKDROP}<div data-open role="dialog" tabindex="-1" data-slot="dialog-content"><button data-slot="dialog-close">Done</button></div></div><script type="module">import { openRendered } from '/parts/base-ui/dialog.ts'; document.getElementById('add').addEventListener('click', () => openRendered(document.getElementById('rendered')));</script>`,
		['base-ui/dialog'],
	);
	const attrs = () => page.evaluate(() => [...document.getElementById('add')!.attributes].map((a) => `${a.name}=${a.value}`).join(' '));
	const before = await attrs();
	await page.locator('#add').click();
	await settled(page);
	assert.equal(await page.locator('#rendered').isHidden(), false);
	assert.equal(await attrs(), before);
	await press(page, 'Escape');
	await page.waitForTimeout(100);
	assert.equal(await page.locator('#rendered').isHidden(), true);
	assert.equal(await attrs(), before);
	assert.equal(await page.evaluate(() => document.activeElement?.id), 'add');
	await page.close();
});

// As convert renders shadcn's Base UI Drawer: its Backdrop, Viewport and Popup (a swipe handle, then Drawer.Content), with
// the drawer's own styles reduced to what places it from the swipe variables. A right drawer 400px wide, or a bottom one
// 400px tall whose content holds a list scrolling inside it.
const swipeDrawer = (direction: 'right' | 'down') => {
	const right = direction === 'right';
	const closed = right ? 'translate3d(calc(100% + 2px),0,0)' : 'translate3d(0,calc(100% + 2px),0)';
	return `<style>
	[data-slot=drawer-overlay]{position:fixed;inset:0;background:#000;opacity:calc(0.5 * (1 - var(--drawer-swipe-progress, 0)))}
	[data-slot=drawer-viewport]{position:fixed;inset:0}
	[data-slot=drawer-popup]{position:fixed;display:flex;${right ? 'top:0;bottom:0;right:0;width:400px' : 'left:0;right:0;bottom:0;height:400px;flex-direction:column'};background:#fff;transform:translate3d(var(--drawer-swipe-movement-x),var(--drawer-swipe-movement-y),0);transition:transform 450ms cubic-bezier(0.22,1,0.36,1)}
	[data-slot=drawer-popup][data-swiping]{transition-duration:0s}
	[data-slot=drawer-popup][data-ending-style]{transform:${closed};transition-duration:calc(var(--drawer-swipe-strength) * 400ms)}
	[data-slot=drawer-swipe-handle]{flex:none;${right ? 'width:24px' : 'height:24px'}}
	[data-drawer-content]{flex:1;min-height:0;padding:20px}
	</style>
	<main><button type="button" data-slot="drawer-trigger" data-base-ui-click-trigger aria-haspopup="dialog" aria-expanded="false" id="sw">Open Drawer</button></main>
	<div data-base-ui-portal hidden data-mm-layer="sw">${INTERNAL_BACKDROP}<div role="presentation" data-slot="drawer-overlay" aria-hidden="true" data-base-ui-inert data-closed></div><div role="presentation" data-slot="drawer-viewport" data-closed><div role="dialog" tabindex="-1" data-base-ui-focusable data-slot="drawer-popup" data-swipe-direction="${direction}" data-swipe-axis="${right ? 'x' : 'y'}" data-closed id="sw-popup"><div data-slot="drawer-swipe-handle" aria-hidden="true"></div><div data-drawer-content data-slot="drawer-content"><p>Move goal</p><div id="list" style="height:100px;overflow:auto"><div style="height:400px">Rows</div></div><button type="button" data-slot="drawer-close">Close</button></div></div></div></div>`;
};
const popupBox = async (page: Page) => (await page.locator('#sw-popup').boundingBox())!;
const swipeState = (page: Page) =>
	page.evaluate(() => {
		const popup = document.querySelector<HTMLElement>('#sw-popup')!;
		const overlay = document.querySelector<HTMLElement>('[data-slot=drawer-overlay]')!;
		return { x: popup.style.getPropertyValue('--drawer-swipe-movement-x'), y: popup.style.getPropertyValue('--drawer-swipe-movement-y'), swiping: popup.hasAttribute('data-swiping') && overlay.hasAttribute('data-swiping'), progress: overlay.style.getPropertyValue('--drawer-swipe-progress') };
	});
const opened = (page: Page) => page.locator('#sw').getAttribute('aria-expanded');
/**
 * Moves from `from` by (dx, dy) in `moves` moves `gap` ms apart, pressed with the mouse or a touch; resolves with how far
 * the popup has moved and the swipe state at the middle move, and the strength it was left with after release. Base UI
 * starts the drag where the first move lands, so the first move's distance is not counted.
 *
 * The drawer reads its speeds from the events' own times, so each event carries the time it is meant to have (the
 * press at 0, move i at i gaps, 1 ms apart for no gap, the release a gap after the last move): how long a loaded machine
 * takes between them does not change what the drawer measures.
 */
async function swipe(page: Page, from: { x: number; y: number }, dx: number, dy: number, { moves = 10, gap = 50, touch = false } = {}) {
	const rest = await popupBox(page);
	const cdp = await page.context().newCDPSession(page);
	const to = (i: number) => ({ x: from.x + (dx * i) / moves, y: from.y + (dy * i) / moves });
	// Seconds since 1970, as the protocol takes event times; the page's own now, so the times are not before its load.
	const start = (await page.evaluate(() => performance.timeOrigin + performance.now())) / 1000;
	const step = Math.max(gap, 1);
	const at = (ms: number) => start + ms / 1000;
	const mouse = (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', p: { x: number; y: number }, ms: number, buttons: number) => cdp.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons, clickCount: 1, timestamp: at(ms) });
	if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from], timestamp: at(0) });
	else {
		await mouse('mouseMoved', from, 0, 0);
		await mouse('mousePressed', from, 0, 1);
	}
	let mid = { dx: 0, dy: 0, state: await swipeState(page) };
	for (let i = 1; i <= moves; i++) {
		if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to(i)], timestamp: at(i * step) });
		else await mouse('mouseMoved', to(i), i * step, 1);
		if (gap) await page.waitForTimeout(gap);
		if (i === Math.ceil(moves / 2)) {
			const box = await popupBox(page);
			mid = { dx: Math.round((box.x - rest.x) * 100) / 100, dy: Math.round((box.y - rest.y) * 100) / 100, state: await swipeState(page) };
		}
	}
	const release = moves * step + gap;
	if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: at(release) });
	else await mouse('mouseReleased', to(moves), release, 0);
	const strength = await page.locator('#sw-popup').evaluate((el) => el.style.getPropertyValue('--drawer-swipe-strength'));
	await cdp.detach();
	return { mid, strength };
}
// The spring back and the exit take at most 450 ms.
const afterTransition = (page: Page) => page.waitForTimeout(600);

test("Base UI Drawer: a mouse drag from its swipe handle moves it along its direction through Base UI's swipe variables, with resistance the other way; released short and slow it springs back, past half its width or fast it closes with a swipe strength", async () => {
	const page = await open(swipeDrawer('right'), ['base-ui/dialog']);
	await page.getByText('Open Drawer').click();
	await afterTransition(page);
	assert.equal((await popupBox(page)).x, 600);
	const handle = { x: 612, y: 400 };

	// 150px in 10 moves 50ms apart: 135px counted, 0.3 px/ms, under FAST_SWIPE_VELOCITY and half of 400px.
	const short = await swipe(page, handle, 150, 0);
	assert.equal(short.mid.dx, 60, 'at the fifth move it is 4 moves of 15px along, under the pointer');
	assert.deepEqual(short.mid.state, { x: '60px', y: '0px', swiping: true, progress: '0.15' }, 'the movement variable and data-swiping on popup and backdrop, the backdrop at 60/400 of its progress');
	assert.equal(await opened(page), 'true');
	assert.deepEqual(await swipeState(page), { x: '0px', y: '0px', swiping: false, progress: '0' }, 'released, the variables go back to rest');
	await afterTransition(page);
	assert.equal((await popupBox(page)).x, 600, 'and it springs back');

	// Against its direction it moves by the square root of the distance.
	const against = await swipe(page, handle, -100, 0);
	assert.equal(against.mid.dx, -6.32, 'at 40px against, it is sqrt(40) along');
	assert.equal(await opened(page), 'true', 'a drag against its direction never closes it');
	await afterTransition(page);

	// A drag that starts on Drawer.Content is left to text selection: the drawer stays put.
	const content = await swipe(page, { x: 800, y: 400 }, 300, 0);
	assert.equal(content.mid.dx, 0);
	assert.equal(await opened(page), 'true');

	// 300px slowly: 270px counted, past half of 400px.
	const long = await swipe(page, handle, 300, 0);
	assert.equal(await opened(page), 'false', 'released past half its width, it closes');
	const strength = Number(long.strength);
	assert.ok(strength > 0.1 && strength < 1, `the exit is scaled by the remaining distance over the release velocity (${long.strength})`);
	assert.equal(await page.locator('#sw-popup').getAttribute('data-swipe-dismiss'), '');
	await afterTransition(page);
	assert.equal(await page.locator('[data-base-ui-portal]').evaluate((el) => (el as HTMLElement).hidden), true, 'and its exit ends');

	await page.getByText('Open Drawer').click();
	assert.deepEqual(await swipeState(page), { x: '0px', y: '0px', swiping: false, progress: '0' }, 'opened again, it starts from rest');
	assert.equal(await page.locator('#sw-popup').evaluate((el) => [el.hasAttribute('data-swipe-dismiss'), el.style.getPropertyValue('--drawer-swipe-strength')].join()), 'false,1');
	await afterTransition(page);
	// A flick: 60px counted in no time, over 0.5 px/ms.
	const flick = await swipe(page, handle, 90, 0, { moves: 3, gap: 0 });
	assert.equal(await opened(page), 'false', 'a fast flick closes it however short');
	assert.ok(Number(flick.strength) < 1, `and its exit is quicker (${flick.strength})`);
	await page.close();
});

test('Base UI Drawer: a touch swipes a bottom drawer from anywhere on it, its content and buttons too, but a list scrolled inside it scrolls instead', async () => {
	const page = await open(swipeDrawer('down'), ['base-ui/dialog'], true);
	await page.getByText('Open Drawer').click();
	await afterTransition(page);
	assert.equal((await popupBox(page)).y, 400);

	// The list, scrolled 200px: a touch on it moving down 150px is the list's, which never reaches its top.
	await page.locator('#list').evaluate((el) => (el.scrollTop = 200));
	const list = (await page.locator('#list').boundingBox())!;
	const scrolled = await swipe(page, { x: 300, y: list.y + 50 }, 0, 150, { touch: true });
	assert.equal(scrolled.mid.dy, 0, 'the drawer stays put');
	assert.equal(await opened(page), 'true');

	// On the content's text, a slow short swipe follows the finger from the first move the page is sent (Chrome holds back
	// moves inside its touch slop) and springs back.
	await page.evaluate(() => addEventListener('touchmove', (e) => ((window as unknown as { first?: number }).first ??= e.touches[0]!.clientY), { capture: true }));
	const text = (await page.getByText('Move goal').boundingBox())!;
	const short = await swipe(page, { x: text.x + 10, y: text.y + 5 }, 0, 150, { touch: true });
	const first = await page.evaluate(() => (window as unknown as { first: number }).first);
	// The fifth move is at text.y + 5 + 75.
	const along = Math.round((text.y + 80 - first) * 100) / 100;
	assert.ok(along >= 45, `the fifth move is at least three moves of 15px past the first one sent (${along})`);
	assert.equal(short.mid.dy, along, 'under the finger');
	assert.deepEqual(short.mid.state, { x: '0px', y: `${along}px`, swiping: true, progress: `${along / 400}` });
	assert.equal(await opened(page), 'true');
	await afterTransition(page);
	assert.equal((await popupBox(page)).y, 400);

	// From the Close button, past half its height: a touch on a button still swipes a drawer.
	const close = (await page.getByText('Close').boundingBox())!;
	await swipe(page, { x: close.x + 5, y: close.y + 5 }, 0, 300, { touch: true });
	assert.equal(await opened(page), 'false');
	await page.close();
});
