// A finger held on a phone: each element the original opens something on with a right click at a desktop width is held (touch down, still, up) at a phone width with touch input, old and new, in Chromium.
// iOS fires no contextmenu for a held touch, so a page that opens its context menu for a finger times the pointerdown itself; the held finger here fires no contextmenu either.
import { devices, type Browser, type Page } from 'playwright';
import { openPage, type SideEnv } from './browser.ts';
import { DESTRUCTIVE } from './destructive.ts';
import { loadPage } from './infrastructure.ts';
import { CLICKABLE, locate, quiet, type Target } from './journeys.ts';
import { HOLD_MS, MAX_HELD, MAX_TRIED, type Held, type LongPressRow } from './long-press-compare.ts';
import { readOpened } from './menus.ts';
import { touchViewport } from './touch.ts';
import { TOUCH_PROFILES } from './touch-compare.ts';
import { VIEWPORTS, type Viewport } from './types.ts';

const MARK = 'data-markless-migrate-held';
const ACT_MS = 3_000;
const PHONE = 'android';

// In the page: the outermost shown elements that cancel a right click event dispatched on them (as a context menu's trigger does), marked in document order.
function takesRightClick(arg: { mark: string; max: number }): { name: string }[] {
	for (const el of document.querySelectorAll(`[${arg.mark}]`)) el.removeAttribute(arg.mark);
	const out: { name: string }[] = [];
	let visited = 0;
	const walk = (el: Element) => {
		if (out.length >= arg.max || visited >= 5_000) return;
		visited++;
		const shown = el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
		if (!shown && getComputedStyle(el).display !== 'contents') return;
		const r = el.getBoundingClientRect();
		if (shown && r.width > 0 && r.height > 0 && el !== document.body) {
			const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, button: 2, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, view: window });
			el.dispatchEvent(event);
			if (event.defaultPrevented) {
				const text = (el.textContent ?? '').replace(/[ \t\n\r]+/g, ' ').trim();
				el.setAttribute(arg.mark, String(out.length));
				out.push({ name: (text || el.getAttribute('aria-label') || el.getAttribute('title') || '').slice(0, 80) });
				return;
			}
		}
		for (const child of el.children) walk(child);
	};
	walk(document.body);
	return out;
}

async function session(browser: Browser, env: SideEnv, viewport: Viewport) {
	const { context, page } = await openPage(browser, env, viewport, { sameOriginOnly: true });
	const pending = new Set<unknown>();
	page.on('request', (r) => pending.add(r));
	page.on('requestfinished', (r) => pending.delete(r));
	page.on('requestfailed', (r) => pending.delete(r));
	page.on('dialog', (d) => void d.dismiss().catch(() => {}));
	const inflight = () => pending.size;
	return { page, inflight, fresh: async (url: string) => (await loadPage(page, url), await quiet(page, inflight)), close: () => context.close().catch(() => {}) };
}

const failure = (error: unknown) => (error as Error).message.split('\n')[0]!.slice(0, 160);

/** On the original at a desktop width: the elements that take a right click and open something with it, at most MAX_HELD. */
async function discover(browser: Browser, env: SideEnv, url: string, viewport: Viewport): Promise<{ found: number; opened: { target: Target; rightClick: Held }[] }> {
	const s = await session(browser, env, viewport);
	try {
		await s.fresh(url);
		const listed = (await s.page.evaluate(takesRightClick, { mark: MARK, max: MAX_TRIED }).catch(() => [])) ?? [];
		const targets: Target[] = [];
		for (const [i, { name }] of listed.entries()) {
			if (!name || DESTRUCTIVE.test(name)) continue;
			const t = { role: CLICKABLE, name, nth: 0 };
			const at = await locate(s.page, t).evaluateAll((els, [mark, n]) => els.findIndex((e) => e.getAttribute(mark!) === n || Boolean(e.closest(`[${mark}="${n}"]`))), [MARK, String(i)]).catch(() => -1);
			if (at >= 0 && !targets.some((x) => x.name === name && x.nth === at)) targets.push({ ...t, nth: at });
		}
		const opened: { target: Target; rightClick: Held }[] = [];
		for (const target of targets) {
			if (opened.length >= MAX_HELD) break;
			await s.fresh(url);
			const rightClick = await readOpened(s.page, () => locate(s.page, target).click({ button: 'right', timeout: ACT_MS }), s.inflight).catch((error: unknown) => ({ layers: 0, items: [], failed: failure(error) }));
			if (rightClick.layers || rightClick.items.length) opened.push({ target, rightClick });
		}
		return { found: listed.length, opened };
	} finally {
		await s.close();
	}
}

/** A finger held still on the target's middle for HOLD_MS on a fresh page, with no contextmenu fired for it, and what then opened. */
async function holdOnce(browser: Browser, env: SideEnv, url: string, viewport: Viewport, target: Target): Promise<Held> {
	const s = await session(browser, env, viewport);
	try {
		await s.fresh(url);
		// As on iOS: a held touch fires no contextmenu, whatever Chromium's own long-press gesture would.
		await s.page.evaluate(() => addEventListener('contextmenu', (e) => (e.isTrusted ? (e.stopImmediatePropagation(), e.preventDefault()) : undefined), true));
		const control = locate(s.page, target);
		await control.scrollIntoViewIfNeeded({ timeout: ACT_MS }).catch(() => {});
		const box = await control.boundingBox({ timeout: ACT_MS });
		if (!box) throw new Error('it is not shown at this width');
		const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
		const cdp = await s.page.context().newCDPSession(s.page);
		return await readOpened(s.page, async () => {
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
			await new Promise((done) => setTimeout(done, HOLD_MS));
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		}, s.inflight);
	} catch (error) {
		return { layers: 0, items: [], failed: failure(error) };
	} finally {
		await s.close();
	}
}

const alike = (a: Held, b: Held) => !a.failed && !b.failed && a.layers > 0 === b.layers > 0 && a.items.map((i) => `${i.role} ${i.name}`).sort().join('\n') === b.items.map((i) => `${i.role} ${i.name}`).sort().join('\n');

export async function observeLongPress(browser: Browser, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, viewports: readonly Viewport[]): Promise<LongPressRow> {
	const desktop = viewports.find((v) => !v.isMobile) ?? VIEWPORTS.find((v) => !v.isMobile)!;
	const phone = touchViewport(PHONE);
	const userAgent = devices[TOUCH_PROFILES.find((p) => p.name === PHONE)!.device]!.userAgent;
	const onPhone = (env: SideEnv): SideEnv => (env.userAgent ? env : { ...env, userAgent });
	const url = (env: SideEnv) => new URL(route, env.origin).href;
	const { found, opened } = await discover(browser, sides.old, url(sides.old), desktop);
	const held: LongPressRow['held'][number][] = [];
	for (const { target, rightClick } of opened) {
		const [a, next] = await Promise.all([sides.old, sides.new].map((env) => holdOnce(browser, onPhone(env), url(env), phone, target)));
		const olds = alike(a!, next!) || a!.failed || !(a!.layers || a!.items.length) ? [a!] : [a!, await holdOnce(browser, onPhone(sides.old), url(sides.old), phone, target)];
		held.push({ target, rightClick, olds, next: next! });
	}
	return { viewport: phone.name, found, held };
}
