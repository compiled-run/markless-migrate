// The Base UI NavigationMenu port on markup as convert renders it, driven through parts/index.ts in a real browser,
// against what @base-ui/react 1.6 (NavigationMenuTrigger, its focus guards, the list and content CompositeRoots) does.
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
async function open(body: string, ports: readonly string[]): Promise<Page> {
	const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
	const registry = registryModule(ports, '.');
	await page.route('http://parts.test/**', async (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><script type="importmap">{"imports":{"@floating-ui/dom":"/floating.js"}}</script><style>*{box-sizing:border-box}body{margin:0;font:16px sans-serif}[hidden]{display:none!important}[role=option]{height:30px}</style></head><body>${body}<script type="module">import { behave, listen } from '/parts/registry.ts'; listen(); for (const type of ['click', 'keydown', 'pointerover', 'pointerout', 'pointerdown', 'focusin', 'focusout', 'input']) document.body.addEventListener(type, behave, true); window.ready = true;</script></body></html>` });
		if (path === '/floating.js') return route.fulfill({ contentType: 'text/javascript', body: FLOATING_STUB });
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

// shadcn's NavigationMenu on Base UI as convert renders it: triggers keyed to their portal (positioner > nav popup with
// the viewport's focus guard > content), a plain link in the list, and what follows the menu on the page.
const content = (key: string, links: readonly string[]) => `<div data-base-ui-portal hidden data-mm-layer="${key}"><div data-side="bottom" data-align="start" role="presentation" style="position:absolute;left:0;top:300px" data-closed><nav id="${key}-popup" tabindex="-1" data-closed><span aria-hidden="true" tabindex="0" data-base-ui-focus-guard style="position:fixed;width:1px;height:1px"></span><div><div data-slot="navigation-menu-content" data-closed><ul>${links.map((l) => `<li><a data-slot="navigation-menu-link" href="#${l}">${l}</a></li>`).join('')}</ul></div></div></nav></div></div>`;
const trigger = (key: string, label: string) => `<li data-slot="navigation-menu-item"><button type="button" tabindex="0" aria-expanded="false" data-base-ui-navigation-menu-trigger data-slot="navigation-menu-trigger" data-mm-key="${key}">${label}</button></li>`;
const MENU = `<main><nav data-slot="navigation-menu"><ul data-slot="navigation-menu-list">${trigger('t1', 'Getting started')}${trigger('t2', 'Components')}<li data-slot="navigation-menu-item"><a data-slot="navigation-menu-link" href="#docs">Docs</a></li></ul></nav><button type="button">After</button></main>${content('t1', ['Introduction', 'Installation'])}${content('t2', ['Alert Dialog', 'Hover Card'])}`;
const state = (page: Page) =>
	page.evaluate(() => {
		const t = [...document.querySelectorAll('[data-slot="navigation-menu-trigger"]')].map((b) => `${b.textContent}:${b.getAttribute('aria-expanded')}${b.hasAttribute('data-popup-open') ? '+open' : ''}${b.hasAttribute('data-pressed') ? '+pressed' : ''}`);
		const open = [...document.querySelectorAll<HTMLElement>('[data-mm-layer]')].filter((l) => !l.hidden).map((l) => l.dataset.mmLayer);
		return { triggers: t.join(' '), open: open.join(' ') || '-', focus: document.activeElement?.textContent?.trim() ?? '' };
	});

test('Base UI NavigationMenu: the trigger shows its open state; Enter opens with focus at the content\'s start, Tab and Shift+Tab move through and out, Escape returns to the trigger', async () => {
	const page = await open(MENU, ['base-ui/navigation-menu']);
	await page.getByText('Getting started').focus();
	await press(page, 'Enter');
	assert.deepEqual(await state(page), { triggers: 'Getting started:true+open+pressed Components:false', open: 't1', focus: 'Introduction' });
	await press(page, 'Tab');
	assert.equal((await state(page)).focus, 'Installation');
	await press(page, 'Tab');
	assert.deepEqual(await state(page), { triggers: 'Getting started:true+open+pressed Components:false', open: 't1', focus: 'Components' }, 'past its last link, on after the trigger, still in the menu');
	await page.getByText('Introduction').focus();
	await page.keyboard.press('Shift+Tab');
	await settled(page);
	assert.equal((await state(page)).focus, 'Getting started');
	await press(page, 'Tab');
	assert.equal((await state(page)).focus, 'Introduction', 'Tab from the open trigger enters its content');
	await press(page, 'Escape');
	await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-mm-layer="t1"]')!.hidden);
	assert.deepEqual(await state(page), { triggers: 'Getting started:false Components:false', open: '-', focus: 'Getting started' });
	await page.close();
});

test('Base UI NavigationMenu keys: the side arrows move along the list without wrapping, ArrowDown opens, the arrows wrap in the content', async () => {
	const page = await open(MENU, ['base-ui/navigation-menu']);
	await page.getByText('Getting started').focus();
	await press(page, 'ArrowLeft');
	assert.equal((await state(page)).focus, 'Getting started', 'no wrap');
	await press(page, 'ArrowRight');
	await press(page, 'ArrowRight');
	assert.deepEqual(await state(page), { triggers: 'Getting started:false Components:false', open: '-', focus: 'Docs' });
	await press(page, 'ArrowLeft');
	await press(page, 'ArrowDown');
	assert.deepEqual(await state(page), { triggers: 'Getting started:false Components:true+open+pressed', open: 't2', focus: 'Alert Dialog' });
	await press(page, 'ArrowUp');
	assert.equal((await state(page)).focus, 'Hover Card');
	await press(page, 'ArrowRight');
	assert.equal((await state(page)).focus, 'Alert Dialog');
	await page.close();
});

test('Base UI NavigationMenu: Tab past the last link of the last trigger\'s content leaves the menu and closes it', async () => {
	const page = await open(MENU, ['base-ui/navigation-menu']);
	await page.getByText('Components').focus();
	await press(page, 'Enter');
	await press(page, 'Tab');
	await press(page, 'Tab');
	assert.equal((await state(page)).focus, 'Docs', 'the list\'s link follows the trigger');
	await page.getByText('Hover Card').focus();
	await page.getByText('Docs').evaluate((a) => a.remove());
	await press(page, 'Tab');
	await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-mm-layer="t2"]')!.hidden);
	assert.deepEqual(await state(page), { triggers: 'Getting started:false Components:false', open: '-', focus: 'After' });
	await page.close();
});

test('Base UI NavigationMenu: moving the pointer to another trigger morphs one popup from the open one\'s size to the new content\'s, the old content leaving over it and the new one entering', async () => {
	const css = '<style>nav[id$=-popup]{display:block;background:white;box-shadow:0 0 0 1px #ccc;width:var(--popup-width);height:var(--popup-height);transition:width .35s,height .35s,opacity .35s,scale .35s}nav[id$=-popup][data-starting-style]{opacity:0;scale:.9}[data-slot=navigation-menu-content]{transition:opacity .35s}[data-slot=navigation-menu-content][data-ending-style],[data-slot=navigation-menu-content][data-starting-style]{opacity:0}#t1-popup ul{width:300px;height:120px;margin:0}#t2-popup ul{width:500px;height:200px;margin:0}</style>';
	const page = await open(css + MENU.replaceAll('style="position:absolute;left:0;top:300px"', 'style="position:absolute;left:0;top:300px"').replaceAll('<nav id="', '<nav style="--popup-width:auto;--popup-height:auto" id="'), ['base-ui/navigation-menu']);
	// Each shown layer as it is now: its popup's size, frame and opacity, and its content's opacity.
	const frame = () =>
		page.evaluate(() =>
			[...document.querySelectorAll<HTMLElement>('[data-mm-layer]')]
				.filter((l) => !l.hidden)
				.map((l) => {
					const nav = l.querySelector<HTMLElement>('nav')!;
					const content = l.querySelector<HTMLElement>('[data-slot=navigation-menu-content]')!;
					return `${l.dataset.mmLayer} ${nav.offsetWidth}x${nav.offsetHeight} ${getComputedStyle(nav).backgroundColor === 'rgba(0, 0, 0, 0)' ? 'clear' : 'framed'} ${Number(getComputedStyle(nav).opacity).toFixed(1)} content ${Number(getComputedStyle(content).opacity).toFixed(1)}`;
				}),
		);
	// Nothing animating: every transition the last change started has run to its end.
	const still = () => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
	const second = (await page.getByText('Components').boundingBox())!;
	await page.getByText('Getting started').hover();
	await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-mm-layer="t1"]')?.hidden === false);
	await still();
	assert.deepEqual(await frame(), ['t1 300x120 framed 1.0 content 1.0']);
	await page.evaluate(() => document.querySelectorAll<HTMLElement>('[data-mm-layer] [role=presentation]').forEach((p) => (p.style.pointerEvents = 'none')));
	// The switch is read part way through at a set point, however loaded the machine: every transition it starts is held
	// where it starts (each frame holds those that started), to be set to one moment of its 0.35 s, and its end (the old
	// layer taken away 0.35 s on) waits until the test lets it go. A timer of 0.3 s or more set meanwhile is kept, not run.
	await page.evaluate(() => {
		const w = window as unknown as { held: CSSTransition[]; holding: boolean; kept: (() => void)[] };
		w.held = [];
		w.kept = [];
		w.holding = true;
		const hold = () => {
			if (!w.holding) return;
			for (const a of document.getAnimations()) {
				if (!(a instanceof CSSTransition) || a.playState !== 'running' || w.held.includes(a)) continue;
				a.pause();
				w.held.push(a);
			}
			requestAnimationFrame(hold);
		};
		requestAnimationFrame(hold);
		const timer = window.setTimeout.bind(window);
		window.setTimeout = ((run: () => void, ms?: number, ...args: unknown[]) => {
			if (!w.holding || (ms ?? 0) < 300) return timer(run, ms, ...args);
			w.kept.push(() => run(...(args as [])));
			return 0;
		}) as typeof window.setTimeout;
	});
	await page.mouse.move(second.x + 5, second.y + 5);
	// Under way: both layers shown, the old content leaving, and the old content's fade, the new content's and the new
	// popup's growth started (one frame after the switch, when the new content leaves its starting style).
	const underWay = () =>
		page.evaluate(() => {
			const held = (window as unknown as { held: CSSTransition[] }).held;
			const has = (selector: string, property: string) => held.some((a) => a.transitionProperty === property && (a.effect as KeyframeEffect).target?.matches(selector));
			const t1 = document.querySelector<HTMLElement>('[data-mm-layer="t1"]');
			const t2 = document.querySelector<HTMLElement>('[data-mm-layer="t2"]');
			return t1?.hidden === false && t2?.hidden === false && Boolean(t1.querySelector('[data-slot=navigation-menu-content][data-ending-style]')) && has('[data-mm-layer="t1"] [data-slot=navigation-menu-content]', 'opacity') && has('[data-mm-layer="t2"] [data-slot=navigation-menu-content]', 'opacity') && has('#t2-popup', 'width');
		});
	for (let frames = 0; !(await underWay()); frames++) {
		assert.ok(frames < 100, 'the switch starts within a second of the pointer reaching the other trigger');
		await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
	}
	await page.evaluate(() => {
		for (const a of (window as unknown as { held: CSSTransition[] }).held) a.currentTime = 120;
	});
	const [old, next] = await frame();
	assert.match(old ?? '', /^t1 \d+x\d+ clear 1\.0 content 0\.\d$/, 'the old popup stays, its frame cleared, its content leaving');
	const m = /^t2 (\d+)x(\d+) framed 1\.0 content 0\.\d$/.exec(next ?? '');
	assert.ok(m, `the new popup does not fade or zoom in: ${next}`);
	assert.ok(Number(m![1]) > 300 && Number(m![1]) < 500, `it grows from the old size: ${next}`);
	// Let go: the held transitions run to their end, and the morph's end takes the old layer away.
	await page.evaluate(() => {
		const w = window as unknown as { held: CSSTransition[]; holding: boolean; kept: (() => void)[] };
		w.holding = false;
		for (const a of w.held) a.play();
		for (const run of w.kept.splice(0)) run();
	});
	await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-mm-layer="t1"]')?.hidden === true);
	await still();
	assert.deepEqual(await frame(), ['t2 500x200 framed 1.0 content 1.0']);
	await page.close();
});

