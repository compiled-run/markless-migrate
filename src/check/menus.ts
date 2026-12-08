import type { Browser, Locator, Page } from 'playwright';
import { openPage, type SideEnv } from './browser.ts';
import { DESTRUCTIVE } from './destructive.ts';
import { loadPage } from './infrastructure.ts';
import { locate, quiet, snapshot, stepDiff, type Target } from './journeys.ts';
import { MAX_ITEMS, MAX_OPENERS, type Copies, type MenusRow, type MenusSide, type MenusViewport, type Opened, type Press } from './menus-compare.ts';
import type { Viewport } from './types.ts';

const PRESS_MS = 3_000;
const MARK = 'data-markless-migrate-menu';

type MenusWindow = { __markless_migrate_menus__?: { before: WeakSet<Element>; open: Element[]; doc: true } };

function inPage(arg: { what: 'openers' | 'arm' | 'open' | 'copies' | 'still'; mark: string }): unknown {
	const LAYER = '[role=menu],[role=listbox],[role=dialog],[role=alertdialog],[role=tree],dialog[open],[popover]';
	const ITEM = '[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=option],[role=treeitem],[role=tab],a[href],button,[role=button],[role=link]';
	const LANDMARK = 'nav,[role=navigation],header,[role=banner],footer,[role=contentinfo],main,[role=main],aside,[role=complementary],[role=search]';
	const OPENER = '[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded],[popovertarget],details>summary';
	const IMPLICIT: Record<string, string> = { a: 'link', button: 'button', summary: 'summary', nav: 'navigation', header: 'banner', footer: 'contentinfo', main: 'main', aside: 'complementary', dialog: 'dialog', select: 'combobox', input: 'combobox' };
	const g = globalThis as MenusWindow;
	const shown = (el: Element) => {
		if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
		const r = el.getBoundingClientRect();
		return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
	};
	const roleOf = (el: Element) => el.getAttribute('role') ?? IMPLICIT[el.localName] ?? el.localName;
	const nameOf = (el: Element) => {
		const by = el.getAttribute('aria-labelledby');
		const named = el.getAttribute('aria-label') ?? (by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : '');
		const text = named || (/^(navigation|banner|contentinfo|main|complementary|search|menu|listbox|dialog|alertdialog|tree)$/.test(roleOf(el)) ? '' : el instanceof HTMLElement ? el.innerText : (el.textContent ?? ''));
		return text.replace(/\s+/g, ' ').trim().slice(0, 80);
	};
	const key = (el: Element) => `${roleOf(el)}${nameOf(el) ? ` "${nameOf(el)}"` : ''}`;
	const openLayers = () => {
		const state = g.__markless_migrate_menus__;
		if (!state) return [];
		const controlled = [...document.querySelectorAll('[aria-expanded=true][aria-controls]')].flatMap((el) => (el.getAttribute('aria-controls') ?? '').split(/\s+/).map((id) => document.getElementById(id))).filter((el): el is HTMLElement => Boolean(el));
		return [...new Set([...document.querySelectorAll(LAYER), ...controlled])].filter((el) => shown(el) && !state.before.has(el));
	};
	if (arg.what === 'openers') {
		for (const el of document.querySelectorAll(`[${arg.mark}]`)) el.removeAttribute(arg.mark);
		const out: { role: string; name: string }[] = [];
		for (const el of document.querySelectorAll(OPENER)) {
			if (!shown(el) || el.closest(LAYER)) continue;
			el.setAttribute(arg.mark, String(out.length));
			out.push({ role: roleOf(el), name: nameOf(el) });
		}
		return out;
	}
	if (arg.what === 'arm') {
		for (const el of document.querySelectorAll(`[${arg.mark}-layer]`)) el.removeAttribute(`${arg.mark}-layer`);
		const controlled = [...document.querySelectorAll('[aria-controls]')].flatMap((el) => (el.getAttribute('aria-controls') ?? '').split(/\s+/).map((id) => document.getElementById(id))).filter((el): el is HTMLElement => Boolean(el));
		g.__markless_migrate_menus__ = { before: new WeakSet([...document.querySelectorAll(LAYER), ...controlled].filter(shown)), open: [], doc: true };
		return true;
	}
	if (arg.what === 'open') {
		const state = g.__markless_migrate_menus__;
		if (!state) return [];
		state.open = openLayers();
		for (const el of state.open) el.setAttribute(`${arg.mark}-layer`, '');
		const items = new Map<string, { role: string; name: string }>();
		for (const layer of state.open) for (const el of layer.querySelectorAll(ITEM)) if (shown(el) && nameOf(el) && !items.has(key(el))) items.set(key(el), { role: roleOf(el), name: nameOf(el) });
		return [...items.values()];
	}
	if (arg.what === 'still') {
		const state = g.__markless_migrate_menus__;
		return state ? { doc: true, open: state.open.some((el) => el.isConnected && shown(el)) } : { doc: false, open: false };
	}
	const counts: Record<string, number> = {};
	for (const el of document.querySelectorAll(`${LAYER},${ITEM},${LANDMARK}`)) if (shown(el) && (nameOf(el) || el.matches(LAYER))) counts[key(el)] = (counts[key(el)] ?? 0) + 1;
	return Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 1));
}

const run = <T>(page: Page, what: Parameters<typeof inPage>[0]['what']) => page.evaluate(inPage, { what, mark: MARK }).catch(() => undefined) as Promise<T | undefined>;

async function targetOf(page: Page, i: number, role: string, name: string): Promise<Target | undefined> {
	const t = { role, name, nth: 0 };
	const at = await locate(page, t).evaluateAll((els, [mark, n]) => els.findIndex((e) => e.getAttribute(mark!) === n), [MARK, String(i)]).catch(() => -1);
	return at < 0 ? undefined : { ...t, nth: at };
}

async function press(page: Page, target: Locator, touch: boolean): Promise<void> {
	await target.scrollIntoViewIfNeeded({ timeout: PRESS_MS }).catch(() => {});
	if (touch) await target.tap({ timeout: PRESS_MS });
	else await target.click({ timeout: PRESS_MS });
}

async function side(browser: Browser, env: SideEnv, route: string, viewport: Viewport, openers: readonly Target[]): Promise<MenusSide> {
	const { context, page } = await openPage(browser, env, viewport, { sameOriginOnly: true });
	const pending = new Set<unknown>();
	page.on('request', (r) => pending.add(r));
	page.on('requestfinished', (r) => pending.delete(r));
	page.on('requestfailed', (r) => pending.delete(r));
	page.on('dialog', (d) => void d.dismiss().catch(() => {}));
	const inflight = () => pending.size;
	const touch = Boolean(viewport.isMobile);
	const origins = [new URL(env.origin).origin];
	const fresh = async () => {
		await loadPage(page, new URL(route, env.origin).href);
		await quiet(page, inflight);
	};
	const open = async (opener: Target): Promise<Target[]> => {
		await run(page, 'arm');
		await press(page, locate(page, opener), touch);
		await quiet(page, inflight);
		return ((await run<{ role: string; name: string }[]>(page, 'open')) ?? []).map((f) => ({ ...f, nth: 0 }));
	};
	try {
		await fresh();
		const atLoad = (await run<Copies>(page, 'copies')) ?? {};
		const out: Opened[] = [];
		for (const opener of openers) {
			try {
				await fresh();
				const found = await open(opener);
				const copies = (await run<Copies>(page, 'copies')) ?? {};
				const items = found;
				const presses: Press[] = [];
				for (const item of items.filter((i) => !DESTRUCTIVE.test(i.name)).slice(0, MAX_ITEMS)) {
					await fresh();
					const reopened = await open(opener).catch(() => [] as Target[]);
					if (!reopened.some((r) => r.role === item.role && r.name === item.name)) {
						presses.push({ item, answered: false, effect: 'not shown once its opener was used again', failed: 'not shown once its opener was used again' });
						continue;
					}
					const url = page.url();
					const before = await snapshot(page, origins);
					const inLayer = page.locator(`[${MARK}-layer]`).getByRole(item.role as Parameters<Page['getByRole']>[0], { name: item.name, exact: true }).first();
					try {
						await press(page, inLayer, touch);
					} catch (error) {
						presses.push({ item, answered: false, effect: 'not pressed', failed: (error as Error).message.split('\n')[0]!.slice(0, 160) });
						continue;
					}
					await quiet(page, inflight);
					const still = (await run<{ doc: boolean; open: boolean }>(page, 'still')) ?? { doc: false, open: false };
					const { added, removed } = still.doc ? stepDiff(before, await snapshot(page, origins)) : { added: [], removed: [] };
					const moved = page.url() !== url || !still.doc;
					const effect = moved ? `goes to ${new URL(page.url()).pathname}` : !still.open ? 'closes what was open' : added.length || removed.length ? [...added.slice(0, 2).map((l) => `+ ${l}`), ...removed.slice(0, 2).map((l) => `- ${l}`)].join(' | ') : 'what it opened stays open and nothing else changes';
					presses.push({ item, answered: moved || !still.open || added.length + removed.length > 0, effect });
				}
				out.push({ opener, copies, items, presses });
			} catch (error) {
				out.push({ opener, failed: (error as Error).message.split('\n')[0]!.slice(0, 160), copies: {}, items: [], presses: [] });
			}
		}
		return { atLoad, opened: out };
	} finally {
		await context.close().catch(() => {});
	}
}

export const LAYER = `[${MARK}-layer]`;

export async function listOpeners(page: Page): Promise<Target[]> {
	const openers: Target[] = [];
	const listed = (await run<{ role: string; name: string }[]>(page, 'openers')) ?? [];
	for (const [i, o] of listed.entries()) {
		if (openers.length >= MAX_OPENERS) break;
		if (!o.name || DESTRUCTIVE.test(o.name)) continue;
		const t = await targetOf(page, i, o.role, o.name);
		if (t && !openers.some((x) => x.role === t.role && x.name === t.name && x.nth === t.nth)) openers.push(t);
	}
	return openers;
}

/** What `act` opens: how many layers (a menu, listbox, dialog, popover, or what `aria-controls` names) are newly shown, and the named items in them. */
export async function readOpened(page: Page, act: () => Promise<void>, inflight: () => number): Promise<{ layers: number; items: { role: string; name: string }[] }> {
	await run(page, 'arm');
	await act();
	await quiet(page, inflight);
	const items = (await run<{ role: string; name: string }[]>(page, 'open')) ?? [];
	return { layers: await page.locator(LAYER).count().catch(() => 0), items };
}

export async function openedBy(page: Page, act: () => Promise<void>, inflight: () => number): Promise<number> {
	const { layers, items } = await readOpened(page, act, inflight);
	return items.length + (layers ? 1 : 0);
}

export const pressOpener = (page: Page, opener: Target, touch = false) => press(page, locate(page, opener), touch);

/** OLD's half of one viewport: the openers its page lists, which both sides use, and what each opened and its items did on OLD. */
export interface MenusOld {
	readonly viewport: string;
	readonly found: number;
	readonly openers: readonly Target[];
	readonly old: MenusSide;
}

/** OLD's half of a viewport, stored; undefined where none is, and OLD is observed live. */
export type StoredMenus = (viewport: string) => MenusOld | undefined;

async function openersOf(browser: Browser, old: SideEnv, route: string, viewport: Viewport): Promise<{ found: number; openers: Target[] }> {
	const { context, page } = await openPage(browser, old, viewport, { sameOriginOnly: true });
	try {
		await loadPage(page, new URL(route, old.origin).href);
		await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});
		const found = ((await run<unknown[]>(page, 'openers')) ?? []).length;
		return { found, openers: await listOpeners(page) };
	} finally {
		await context.close().catch(() => {});
	}
}

const rowOf = (viewport: Viewport, half: MenusOld, next: MenusSide): MenusViewport => ({
	viewport: viewport.name,
	input: viewport.isMobile ? 'touch' : 'mouse',
	found: half.found,
	old: half.old,
	new: next,
	skipped: half.old.opened.reduce((n, o) => n + Math.max(0, o.items.length - o.presses.length), 0),
});

/** OLD's half alone, at every viewport: its openers listed, then each opened and its items pressed on OLD. */
export async function observeOldMenus(browser: Browser, old: SideEnv, route: string, viewports: readonly Viewport[]): Promise<MenusOld[]> {
	return Promise.all(
		viewports.map(async (viewport) => {
			const { found, openers } = await openersOf(browser, old, route, viewport);
			return { viewport: viewport.name, found, openers, old: await side(browser, old, route, viewport, openers) };
		}),
	);
}

async function viewportRow(browser: Browser, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, viewport: Viewport, stored?: MenusOld): Promise<MenusViewport> {
	if (stored) return rowOf(viewport, stored, await side(browser, sides.new, route, viewport, stored.openers));
	const { found, openers } = await openersOf(browser, sides.old, route, viewport);
	const [old, next] = await Promise.all([side(browser, sides.old, route, viewport, openers), side(browser, sides.new, route, viewport, openers)]);
	return rowOf(viewport, { viewport: viewport.name, found, openers, old }, next);
}

/** Each viewport's openers, listed on OLD, opened on both sides and their items pressed; OLD's half comes from `stored` where it holds it. */
export async function observeMenus(browser: Browser, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, viewports: readonly Viewport[], stored?: StoredMenus): Promise<MenusRow> {
	return { viewports: await Promise.all(viewports.map((v) => viewportRow(browser, sides, route, v, stored?.(v.name)))) };
}
