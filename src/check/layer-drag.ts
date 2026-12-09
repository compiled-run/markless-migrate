// A finger's drag on an open dialog, drawer or sheet: each layer the original opens (found as the menus stage finds openers) is opened on a fresh page and dragged from inside its popup, at a phone width with touch input; a drag the original's layer follows is run again on the original and on the port.
import type { Browser, CDPSession, Page } from 'playwright';
import { openPage, type SideEnv } from './browser.ts';
import { loadPage } from './infrastructure.ts';
import { locate, quiet, type Target } from './journeys.ts';
import { MAX_DRAGS, MAX_LAYERS, MOVE_PX, type Direction, type Dragged, type Edge, type LayerDragRow, type LayerFound } from './layer-drag-compare.ts';
import { LAYER, listOpeners, openedBy, pressOpener } from './menus.ts';
import { motionEnv } from './motion.ts';
import type { Viewport } from './types.ts';

const AT_ONCE = 3;
const STEPS = 8;
const FRAME_MS = 16;
const SETTLE_MS = 1_500;
const MARK = 'data-markless-migrate-drag';

type Session = { page: Page; cdp: CDPSession; inflight: () => number; close: () => Promise<void> };

async function session(browser: Browser, env: SideEnv, viewport: Viewport): Promise<Session> {
	// Motion allowed and the clock ticking: a drawer follows the finger and measures its speed as on a phone.
	const { context, page } = await openPage(browser, motionEnv(env, false), viewport, { sameOriginOnly: true });
	const pending = new Set<unknown>();
	page.on('request', (r) => pending.add(r));
	page.on('requestfinished', (r) => pending.delete(r));
	page.on('requestfailed', (r) => pending.delete(r));
	page.on('dialog', (d) => void d.dismiss().catch(() => {}));
	const cdp = await context.newCDPSession(page);
	return { page, cdp, inflight: () => pending.size, close: () => context.close().catch(() => {}) };
}

// Running animations and transitions end, or the wait gives up.
const settle = (page: Page) => page.evaluate((ms) => Promise.race([Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))), new Promise((r) => ((globalThis as { __markless_migrate_timer__?: typeof setTimeout }).__markless_migrate_timer__ ?? setTimeout)(r, ms))]).then(() => true), SETTLE_MS).catch(() => false);

// In the page: marks the dialog among the layers the opener opened, and reads its box, the edge of the view it is attached to, and a point inside it to drag from that is on no control and in nothing that scrolls.
function markLayer(arg: { layer: string; mark: string }): { layer: string; edge?: Edge; box: { x: number; y: number; width: number; height: number }; from?: { x: number; y: number } } | null {
	const DIALOG = '[role=dialog],[role=alertdialog],dialog';
	const CONTROL = 'a[href],button,input,select,textarea,label,summary,[contenteditable=""],[contenteditable=true],[role=button],[role=link],[role=slider],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=option],[role=combobox],[role=textbox]';
	for (const el of document.querySelectorAll(`[${arg.mark}]`)) el.removeAttribute(arg.mark);
	const el = [...document.querySelectorAll(arg.layer)].find((e) => e.matches(DIALOG));
	if (!el) return null;
	el.setAttribute(arg.mark, '');
	const r = el.getBoundingClientRect();
	const near = 2;
	const at = { bottom: r.bottom >= innerHeight - near, top: r.top <= near, left: r.left <= near, right: r.right >= innerWidth - near };
	const edges = (Object.keys(at) as Edge[]).filter((k) => at[k]);
	const edge = edges.length === 1 ? edges[0] : edges.length === 3 ? (['bottom', 'top', 'left', 'right'] as Edge[]).find((k) => !at[({ bottom: 'top', top: 'bottom', left: 'right', right: 'left' } as const)[k]]) : undefined;
	const scrolls = (e: Element) => {
		const s = getComputedStyle(e);
		return (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) || (/(auto|scroll)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1);
	};
	const clear = (hit: Element | null, strict: boolean) => {
		if (!hit || !el.contains(hit) || hit.closest(CONTROL)) return false;
		if (!strict) return true;
		for (let e: Element | null = hit; e; e = e === el ? null : e.parentElement) if (scrolls(e)) return false;
		return true;
	};
	const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight), left = Math.max(r.left, 0), right = Math.min(r.right, innerWidth);
	const points: { x: number; y: number }[] = [];
	for (const fy of [0.04, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8]) for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) points.push({ x: Math.round(left + (right - left) * fx), y: Math.round(top + (bottom - top) * fy) });
	const from = points.find((p) => clear(document.elementFromPoint(p.x, p.y), true)) ?? points.find((p) => clear(document.elementFromPoint(p.x, p.y), false));
	const role = el.getAttribute('role') ?? 'dialog';
	const by = el.getAttribute('aria-labelledby');
	const name = (el.getAttribute('aria-label') ?? (by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : '')).replace(/\s+/g, ' ').trim().slice(0, 60);
	return { layer: `${role}${name ? ` "${name}"` : ''}`, ...(edge ? { edge } : {}), box: { x: r.x, y: r.y, width: r.width, height: r.height }, ...(from ? { from } : {}) };
}

// In the page: the marked layer's box, or whether it is still shown.
function readLayer(mark: string): { x: number; y: number; open: boolean } | null {
	const el = document.querySelector(`[${mark}]`);
	if (!el || !el.isConnected) return null;
	const r = el.getBoundingClientRect();
	const open = el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
	return { x: r.x, y: r.y, open };
}

const touch = (s: Session, type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) => s.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 0, radiusX: 1, radiusY: 1, force: 1 }] : [] });

// The page's record of the last touch point it was given: Chromium hands a touch move to the page with the next frame, after
// Input.dispatchTouchEvent has returned, so a read waits for the move it follows to have reached the page.
const TOUCHED = '__marklessMigrateTouched';
const recordTouches = (s: Session) => s.page.evaluate((key) => addEventListener('touchmove', (e) => { const t = e.touches[0]; if (t) (window as unknown as Record<string, unknown>)[key] = { x: t.clientX, y: t.clientY }; }, { capture: true, passive: true }), TOUCHED);
// The page has handled the finger's move to `p`, or the wait gives up (a page that took the touch's target away is told no more moves).
const touched = (s: Session, p: { x: number; y: number }) => s.page.waitForFunction(({ key, p }) => { const t = (window as unknown as Record<string, { x: number; y: number } | undefined>)[key]; return Boolean(t && Math.abs(t.x - p.x) < 1 && Math.abs(t.y - p.y) < 1); }, { key: TOUCHED, p }, { timeout: SETTLE_MS }).then(() => true, () => false);

const VECTOR: Record<Direction, { x: number; y: number }> = { down: { x: 0, y: 1 }, up: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

/** How far a drag goes: 40% of the layer along the drag, between 60 and 240 px. */
const distanceOf = (box: { width: number; height: number }, edge: Edge | undefined) => Math.round(Math.min(240, Math.max(60, 0.4 * (edge === 'left' || edge === 'right' ? box.width : box.height))));

/** Down and up, and toward the edge the layer is attached to when that is a side. */
const directionsOf = (edge: Edge | undefined): Direction[] => (['down', 'up', ...(edge === 'left' || edge === 'right' ? [edge] : [])] as Direction[]).slice(0, MAX_DRAGS);

async function open(s: Session, url: string, opener: Target): Promise<ReturnType<typeof markLayer>> {
	await loadPage(s.page, url);
	await quiet(s.page, s.inflight);
	const opened = await openedBy(s.page, () => pressOpener(s.page, opener, true), s.inflight).catch(() => 0);
	if (!opened) return null;
	await settle(s.page);
	return s.page.evaluate(markLayer, { layer: LAYER, mark: MARK }).catch(() => null);
}

/** Drags the opened layer from its point in a direction, a finger's move a frame, and reads it midway and once released and settled. */
async function dragOpen(s: Session, layer: NonNullable<ReturnType<typeof markLayer>>, direction: Direction, distance: number): Promise<Dragged> {
	if (!layer.from) return { failed: 'no point inside the layer that is not on a control' };
	const { innerWidth: w, innerHeight: h } = await s.page.evaluate(() => ({ innerWidth, innerHeight }));
	const v = VECTOR[direction];
	const at = (k: number) => ({ x: Math.min(w - 1, Math.max(1, layer.from!.x + (v.x * distance * k) / (2 * STEPS))), y: Math.min(h - 1, Math.max(1, layer.from!.y + (v.y * distance * k) / (2 * STEPS))) });
	const start = await s.page.evaluate(readLayer, MARK);
	if (!start?.open) return { failed: 'the layer is not shown once opened' };
	await recordTouches(s);
	await touch(s, 'touchStart', at(0));
	for (let k = 1; k <= STEPS; k++) {
		await touch(s, 'touchMove', at(k));
		await s.page.waitForTimeout(FRAME_MS);
	}
	// Midway is where the page has followed the finger to: its last move handled, not the frame the read happens to land on.
	await touched(s, at(STEPS));
	const mid = await s.page.evaluate(readLayer, MARK).catch(() => null);
	for (let k = STEPS + 1; k <= 2 * STEPS; k++) {
		await touch(s, 'touchMove', at(k));
		await s.page.waitForTimeout(FRAME_MS);
	}
	await touch(s, 'touchEnd');
	await settle(s.page);
	await quiet(s.page, s.inflight);
	await settle(s.page);
	const after = await s.page.evaluate(readLayer, MARK).catch(() => null);
	return { from: layer.from, ...(mid ? { mid: { dx: mid.x - start.x, dy: mid.y - start.y } } : { mid: { dx: 0, dy: 0 } }), open: Boolean(after?.open) };
}

const failure = (error: unknown): Dragged => ({ failed: (error as Error).message.split('\n')[0]!.slice(0, 160) });

async function dragOnce(browser: Browser, env: SideEnv, route: string, viewport: Viewport, found: LayerFound, direction: Direction): Promise<Dragged> {
	const s = await session(browser, env, viewport);
	try {
		const layer = await open(s, new URL(route, env.origin).href, found.opener);
		if (!layer) return { failed: `tapping ${found.opener.role} "${found.opener.name}" opens no dialog` };
		return await dragOpen(s, layer, direction, found.distance);
	} catch (error) {
		return failure(error);
	} finally {
		await s.close();
	}
}

/** On the old page: each opener that may open a dialog is tapped on a fresh page, and each layer it opens dragged in each direction, on a fresh page each. */
async function discover(browser: Browser, env: SideEnv, route: string, viewport: Viewport): Promise<{ tried: number; drags: { layer: LayerFound; direction: Direction; old: Dragged }[]; layers: LayerFound[] }> {
	const s = await session(browser, env, viewport);
	const url = new URL(route, env.origin).href;
	const layers: LayerFound[] = [];
	const drags: { layer: LayerFound; direction: Direction; old: Dragged }[] = [];
	let tried = 0;
	try {
		await loadPage(s.page, url);
		await quiet(s.page, s.inflight);
		const openers: Target[] = [];
		for (const o of await listOpeners(s.page)) {
			// A control that says it opens a menu, a listbox, a tree or a grid opens no dialog.
			const popup = await locate(s.page, o).getAttribute('aria-haspopup', { timeout: 1_000 }).catch(() => null);
			if (!popup || popup === 'dialog' || popup === 'true') openers.push(o);
		}
		for (const opener of openers) {
			if (layers.length >= MAX_LAYERS) break;
			tried++;
			let layer = await open(s, url, opener).catch(() => null);
			if (!layer) continue;
			const found: LayerFound = { opener, layer: layer.layer, ...(layer.edge ? { edge: layer.edge } : {}), distance: distanceOf(layer.box, layer.edge) };
			layers.push(found);
			for (const [i, direction] of directionsOf(layer.edge).entries()) {
				if (i > 0) layer = await open(s, url, opener).catch(() => null);
				const old = layer ? await dragOpen(s, layer, direction, found.distance).catch(failure) : { failed: 'it opens no dialog when tapped again' };
				drags.push({ layer: found, direction, old });
			}
		}
	} finally {
		await s.close();
	}
	return { tried, layers, drags };
}

const follows = (d: Dragged) => Boolean(d.mid && Math.max(Math.abs(d.mid.dx), Math.abs(d.mid.dy)) > MOVE_PX);

export async function observeLayerDrag(browser: Browser, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, viewport: Viewport): Promise<LayerDragRow> {
	const { tried, layers, drags } = await discover(browser, sides.old, route, viewport);
	const out: LayerDragRow['drags'][number][] = drags.filter((d) => !follows(d.old)).map((d) => ({ layer: d.layer, direction: d.direction, olds: [d.old] }));
	const moving = drags.filter((d) => follows(d.old));
	for (let i = 0; i < moving.length; i += AT_ONCE)
		out.push(
			...(await Promise.all(
				moving.slice(i, i + AT_ONCE).map(async (d) => {
					const [b, next] = await Promise.all([sides.old, sides.new].map((env) => dragOnce(browser, env, route, viewport, d.layer, d.direction)));
					return { layer: d.layer, direction: d.direction, olds: [d.old, b!], next: next! };
				}),
			)),
		);
	return { viewport: viewport.name, tried, layers, drags: out };
}
