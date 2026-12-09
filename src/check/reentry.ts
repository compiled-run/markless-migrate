import type { Browser, Page } from 'playwright';
import { openPage, type SideEnv } from './browser.ts';
import { loadPage } from './infrastructure.ts';
import { focusedElement, quiet } from './journeys.ts';
import { MAX_WIDGETS, type FocusAt, type ReentryRow, type ReentryRun, type ReentryWidget } from './reentry-compare.ts';
import type { Viewport } from './types.ts';

// Keys are held as a person holds them, as the widget probes hold them.
const HOLD_MS = 60;
const STEP_TIMEOUT = 2_500;
// A widget's keys run one after another (the next key depends on what the old page answered); widgets run side by side, this many at once.
const AT_ONCE = 2;
// After the arrow, the first of these the old page answers: a key that changes the widget's view (a month, a page of rows) or moves to its end.
const VIEW_KEYS = ['PageUp', 'End'];

type Reentry = {
	find(max: number): ReentryWidget[];
	focus(w: Pick<ReentryWidget, 'role' | 'name' | 'nth' | 'ordinal'>): string;
	where(): { body: boolean; place: string; also: string; view: string };
};

/** In the page (evaluated whole): finds the widgets, focuses one's tab stop, and reads where focus is. */
function installReentry(): void {
	const ROLES = ['grid', 'listbox', 'menu', 'menubar', 'tablist', 'radiogroup', 'toolbar', 'tree', 'treegrid'];
	const COMPOSITE = ROLES.map((r) => `[role="${r}"]`).join(', ');
	const LANDMARK = 'main, nav, header, footer, aside, form, dialog, [role="main"], [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"], [role="form"], [role="search"], [role="dialog"], [role="alertdialog"], [role="region"][aria-label], [role="region"][aria-labelledby]';
	const IMPLICIT: Record<string, string> = { main: 'main', nav: 'navigation', header: 'banner', footer: 'contentinfo', aside: 'complementary', form: 'form', dialog: 'dialog' };
	const shown = (e: Element) => {
		const r = e.getBoundingClientRect();
		return r.width >= 1 && r.height >= 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
	};
	const nameOf = (e: Element) => {
		const by = e.getAttribute('aria-labelledby');
		const label = e.getAttribute('aria-label') ?? (by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : '');
		return label.replace(/\s+/g, ' ').trim().slice(0, 60);
	};
	const roleOf = (e: Element) => e.getAttribute('role') ?? IMPLICIT[e.localName] ?? e.localName;
	const holder = (w: Element) => [w, ...w.querySelectorAll('[aria-activedescendant]')].find((e): e is HTMLElement => e instanceof HTMLElement && e.hasAttribute('aria-activedescendant') && e.tabIndex >= 0 && (e === w || e.closest(COMPOSITE) === w));
	const owned = (w: Element) => [...w.querySelectorAll('[tabindex]')].filter((e): e is HTMLElement => e instanceof HTMLElement && e.parentElement?.closest(COMPOSITE) === w && !e.matches(COMPOSITE));
	const roving = (w: Element) => {
		const items = owned(w);
		const stops = items.filter((e) => e.getAttribute('tabindex') === '0' && shown(e));
		return stops.length === 1 && items.some((e) => e.getAttribute('tabindex') === '-1') ? stops[0] : undefined;
	};
	const widgets = () => {
		const counts = new Map<string, number>();
		const ordinals = new Map<string, number>();
		const out: { el: Element; role: string; name: string; nth: number; ordinal: number }[] = [];
		for (const el of document.querySelectorAll(COMPOSITE)) {
			if (el.parentElement?.closest(COMPOSITE) || !shown(el)) continue;
			const role = el.getAttribute('role')!;
			const name = nameOf(el);
			const nth = counts.get(`${role}|${name}`) ?? 0;
			counts.set(`${role}|${name}`, nth + 1);
			const ordinal = ordinals.get(role) ?? 0;
			ordinals.set(role, ordinal + 1);
			out.push({ el, role, name, nth, ordinal });
		}
		return out;
	};
	const active = () => {
		let a = document.activeElement;
		while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
		return a;
	};
	const self: Reentry = {
		find(max) {
			const out: ReentryWidget[] = [];
			for (const { el, role, name, nth, ordinal } of widgets()) {
				if (out.length >= max) break;
				const how = holder(el) ? 'aria-activedescendant' : roving(el) ? 'roving tabindex' : undefined;
				if (!how) continue;
				const vertical = el.getAttribute('aria-orientation') === 'vertical' || (/^(listbox|menu|tree|treegrid)$/.test(role) && el.getAttribute('aria-orientation') !== 'horizontal');
				out.push({ role, name, nth, ordinal, how, arrow: vertical ? 'ArrowDown' : 'ArrowRight' });
			}
			return out;
		},
		focus(w) {
			const all = widgets();
			const found = all.find((x) => x.role === w.role && x.name === w.name && x.nth === w.nth) ?? all.filter((x) => x.role === w.role)[w.ordinal];
			if (!found) return `no ${w.role} on the page`;
			const stop = holder(found.el) ?? roving(found.el) ?? owned(found.el).find((e) => e.tabIndex >= 0 && shown(e));
			if (!stop) return `its ${w.role} has no tab stop`;
			(globalThis as { __markless_migrate_reentry_scope__?: Element }).__markless_migrate_reentry_scope__ = found.el.parentElement ?? document.body;
			stop.focus();
			return active() === stop ? '' : 'its tab stop does not take focus';
		},
		where() {
			const a = active();
			const scope = (globalThis as { __markless_migrate_reentry_scope__?: Element }).__markless_migrate_reentry_scope__;
			const view = scope?.isConnected ? (scope instanceof HTMLElement ? scope.innerText : (scope.textContent ?? '')).replace(/\s+/g, ' ').trim() : 'replaced';
			if (!a || a === document.body || a === document.documentElement) return { body: true, place: 'the page', also: '', view };
			const id = a.getAttribute('aria-activedescendant');
			const current = id ? document.getElementById(id) : null;
			const also = current ? ` → ${roleOf(current)} "${(nameOf(current) || (current.textContent ?? '')).replace(/\s+/g, ' ').trim().slice(0, 40)}"` : '';
			const widget = a.closest(COMPOSITE);
			const landmark = a.closest(LANDMARK);
			const at = widget ?? landmark;
			const name = at ? nameOf(at) : '';
			return { body: false, place: at ? `in ${roleOf(at)}${name ? ` "${name}"` : ''}` : 'the page', also, view };
		},
	};
	(globalThis as { __markless_migrate_reentry__?: Reentry }).__markless_migrate_reentry__ = self;
}

type Win = { __markless_migrate_reentry__?: Reentry };

async function session(browser: Browser, env: SideEnv, viewport: Viewport) {
	const { context, page } = await openPage(browser, env, viewport, { sameOriginOnly: true });
	const pending = new Set<unknown>();
	page.on('request', (r) => pending.add(r));
	page.on('requestfinished', (r) => pending.delete(r));
	page.on('requestfailed', (r) => pending.delete(r));
	page.on('dialog', (d) => void d.dismiss().catch(() => {}));
	return { page, inflight: () => pending.size, close: () => context.close().catch(() => {}) };
}

async function fresh(page: Page, url: string, inflight: () => number): Promise<void> {
	await loadPage(page, url);
	await quiet(page, inflight);
	await page.evaluate(installReentry);
}

// The focused element's role and accessible name, as the journeys read focus: the first line of its ARIA snapshot.
async function focusAt(page: Page): Promise<FocusAt & { view: string }> {
	// A key that loaded another document left the reader behind: it is put back to read the page it landed on.
	if (!(await page.evaluate(() => Boolean((globalThis as Win).__markless_migrate_reentry__)))) await page.evaluate(installReentry);
	const where = await page.evaluate(() => (globalThis as Win).__markless_migrate_reentry__!.where());
	if (where.body) return { at: 'the page (body)', place: 'the page', view: where.view };
	const focused = await focusedElement(page);
	const line = (focused ? await focused.ariaSnapshot({ timeout: STEP_TIMEOUT }).catch(() => '') : '').split('\n')[0] ?? '';
	return { at: (line.replace(/^- /, '').replace(/:$/, '') || 'an element with no role') + where.also, place: where.place, view: where.view };
}

/** One run on a fresh page: the widget's tab stop focused, then `key`, Shift+Tab and Tab, each settled before focus is read. */
async function runOnce(browser: Browser, env: SideEnv, route: string, viewport: Viewport, widget: ReentryWidget, key: string): Promise<ReentryRun> {
	const s = await session(browser, env, viewport);
	try {
		await fresh(s.page, new URL(route, env.origin).href, s.inflight);
		const missed = await s.page.evaluate((w) => (globalThis as Win).__markless_migrate_reentry__!.focus(w), widget);
		if (missed) return { answered: false, failed: missed };
		await quiet(s.page, s.inflight);
		const read = async () => {
			await quiet(s.page, s.inflight);
			return focusAt(s.page);
		};
		const press = async (k: string) => {
			await s.page.keyboard.press(k, { delay: HOLD_MS });
			return read();
		};
		const focus = (f: FocusAt): FocusAt => ({ at: f.at, place: f.place });
		const start = await focusAt(s.page);
		const moved = await press(key);
		const out = await press('Shift+Tab');
		const back = await press('Tab');
		return { start: focus(start), key: focus(moved), out: focus(out), back: focus(back), answered: moved.at !== start.at || moved.place !== start.place || moved.view !== start.view };
	} catch (error) {
		return { answered: false, failed: (error as Error).message.split('\n')[0]!.slice(0, 160) };
	} finally {
		await s.close();
	}
}

async function discover(browser: Browser, env: SideEnv, route: string, viewport: Viewport): Promise<ReentryWidget[]> {
	const s = await session(browser, env, viewport);
	try {
		await fresh(s.page, new URL(route, env.origin).href, s.inflight);
		return await s.page.evaluate((max) => (globalThis as Win).__markless_migrate_reentry__!.find(max), MAX_WIDGETS);
	} finally {
		await s.close();
	}
}

/** Each roving-tabindex widget the original renders (up to MAX_WIDGETS): its arrow, then the first view key the old page answers, each followed by Shift+Tab and Tab, on two old pages and one new page. */
export async function observeReentry(browser: Browser, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, viewport: Viewport): Promise<ReentryRow> {
	const widgets = await discover(browser, sides.old, route, viewport);
	const runs: ReentryRow['runs'][number][] = [];
	const drive = async (widget: ReentryWidget) => {
		const out: ReentryRow['runs'][number][] = [];
		const run = async (key: string): Promise<'failed' | 'not answered' | 'compared'> => {
			const a = await runOnce(browser, sides.old, route, viewport, widget, key);
			if (!a.answered || a.failed) {
				out.push({ widget, key, olds: [a] });
				return a.failed ? 'failed' : 'not answered';
			}
			const [b, next] = await Promise.all([runOnce(browser, sides.old, route, viewport, widget, key), runOnce(browser, sides.new, route, viewport, widget, key)]);
			out.push({ widget, key, olds: [a, b], next });
			return 'compared';
		};
		// A widget the old page cannot be driven in is listed once, not once a key.
		if ((await run(widget.arrow)) === 'failed') return out;
		for (const key of VIEW_KEYS) if ((await run(key)) !== 'not answered') break;
		return out;
	};
	for (let i = 0; i < widgets.length; i += AT_ONCE) runs.push(...(await Promise.all(widgets.slice(i, i + AT_ONCE).map(drive))).flat());
	return { widgets, runs };
}
