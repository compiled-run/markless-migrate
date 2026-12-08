import type { Browser, Page } from 'playwright';
import { openPage, type SideEnv } from './browser.ts';
import { DESTRUCTIVE } from './destructive.ts';
import { loadPage } from './infrastructure.ts';
import { describeTarget } from './journeys-compare.ts';
import { quiet, snapshot, stepDiff } from './journeys.ts';
import { LAYER, listOpeners, openedBy, pressOpener } from './menus.ts';
import { MAX_SHORTCUTS, shortcutKeys, type Declared, type Pressed, type ShortcutsRow } from './shortcuts-compare.ts';
import type { Viewport } from './types.ts';

const AT_ONCE = 3;
const DISCOVER = 8;

type Raw = { parts: string[]; joined: 'combo' | 'any'; text: string; where: string; how: 'aria-keyshortcuts' | 'kbd'; rank: number };

// In the page: each shortcut the page declares under `within` (aria-keyshortcuts, or kbd text), with the control or row it sits beside.
function readDeclared(within: string | null): Raw[] {
	const IMPLICIT: Record<string, string> = { a: 'link', button: 'button', li: 'listitem', tr: 'row', dt: 'term', dd: 'definition' };
	const BESIDE = '[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=option],button,a[href],[role=button],[role=link],[role=row],tr,li,dt,dd';
	const text = (el: Element) => (el instanceof HTMLElement && el.checkVisibility() ? el.innerText : (el.textContent ?? '')).replace(/\s+/g, ' ').trim();
	const describe = (el: Element | null) => {
		if (!el) return { where: 'the page', rank: 3 };
		const role = el.getAttribute('role') ?? IMPLICIT[el.localName] ?? el.localName;
		const clone = el.cloneNode(true) as Element;
		for (const k of clone.querySelectorAll('kbd')) k.remove();
		const name = (el.getAttribute('aria-label') ?? (clone.textContent ?? '')).replace(/\s+/g, ' ').trim().slice(0, 60);
		return { where: `${role}${name ? ` "${name}"` : ''}`, rank: /^(menuitem|menuitemcheckbox|menuitemradio|option|button|link)$/.test(role) ? 1 : 2 };
	};
	const roots = within ? [...document.querySelectorAll(within)] : [document.body];
	const out: Raw[] = [];
	for (const root of roots) {
		for (const el of [root, ...root.querySelectorAll('[aria-keyshortcuts]')]) {
			const value = el.getAttribute('aria-keyshortcuts')?.trim();
			if (!value) continue;
			const first = value.split(/\s+/)[0]!;
			out.push({ parts: first.split('+'), joined: 'combo', text: value, where: describe(el).where, how: 'aria-keyshortcuts', rank: 0 });
		}
		const outer = [...root.querySelectorAll('kbd')].filter((k) => !k.parentElement?.closest('kbd'));
		const groups: HTMLElement[][] = [];
		for (const k of outer) {
			const last = groups.at(-1)?.at(-1);
			let between = '';
			let node = k.previousSibling;
			while (node && node !== last && node.nodeType === Node.TEXT_NODE) {
				between = (node.textContent ?? '') + between;
				node = node.previousSibling;
			}
			if (last && node === last && /^[\s+]*$/.test(between)) groups.at(-1)!.push(k);
			else groups.push([k]);
		}
		for (const group of groups) {
			const parts = group.flatMap((k) => (k.querySelector('kbd') ? [...k.querySelectorAll('kbd')].map(text) : [text(k)])).filter(Boolean);
			if (!parts.length) continue;
			const joined = group.some((k, i) => i > 0 && (k.previousSibling?.textContent ?? '').includes('+')) || parts.some((p) => p.length > 1 && p.includes('+')) ? 'combo' : 'any';
			out.push({ parts, joined, text: group.map(text).join(' '), ...describe(group[0]!.closest(BESIDE)), how: 'kbd' });
		}
	}
	return out;
}

async function fresh(page: Page, url: string, inflight: () => number): Promise<void> {
	await loadPage(page, url);
	await quiet(page, inflight);
	await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.()).catch(() => {});
}

async function session(browser: Browser, env: SideEnv, viewport: Viewport) {
	const { context, page } = await openPage(browser, env, viewport, { sameOriginOnly: true });
	const pending = new Set<unknown>();
	page.on('request', (r) => pending.add(r));
	page.on('requestfinished', (r) => pending.delete(r));
	page.on('requestfailed', (r) => pending.delete(r));
	page.on('dialog', (d) => void d.dismiss().catch(() => {}));
	return { page, inflight: () => pending.size, close: () => context.close().catch(() => {}) };
}

const pressKeys = async (page: Page, keys: readonly string[]) => {
	for (const k of keys) await page.keyboard.press(k);
};

async function discover(browser: Browser, env: SideEnv, route: string, viewport: Viewport): Promise<{ declared: Declared[]; unread: string[] }> {
	const s = await session(browser, env, viewport);
	const url = new URL(route, env.origin).href;
	const found: (Raw & { inLayer?: string })[] = [];
	try {
		await fresh(s.page, url, s.inflight);
		const atLoad = await s.page.evaluate(readDeclared, null);
		found.push(...atLoad);
		for (const opener of await listOpeners(s.page)) {
			await fresh(s.page, url, s.inflight);
			const open = await openedBy(s.page, () => pressOpener(s.page, opener), s.inflight).catch(() => 0);
			if (open) found.push(...(await s.page.evaluate(readDeclared, LAYER)).map((r) => ({ ...r, inLayer: `clicking ${describeTarget(opener)}` })));
		}
		const first = atLoad.map((r) => ({ r, keys: shortcutKeys(r.parts, r.joined) })).filter((x) => x.keys && !DESTRUCTIVE.test(x.r.where)).sort((a, b) => a.r.rank - b.r.rank);
		const tried = new Set<string>();
		for (const { r, keys } of first) {
			if (tried.size >= DISCOVER) break;
			if (tried.has(keys!.join(' '))) continue;
			tried.add(keys!.join(' '));
			await fresh(s.page, url, s.inflight);
			const open = await openedBy(s.page, () => pressKeys(s.page, keys!), s.inflight).catch(() => 0);
			if (open) found.push(...(await s.page.evaluate(readDeclared, LAYER)).map((x) => ({ ...x, inLayer: `pressing "${r.text}"` })));
		}
	} finally {
		await s.close();
	}
	const declared: Declared[] = [];
	const unread: string[] = [];
	for (const r of [...found].sort((a, b) => a.rank - b.rank)) {
		const keys = shortcutKeys(r.parts, r.joined);
		if (!keys) {
			unread.push(`"${r.text}" on ${r.where}`);
			continue;
		}
		if (declared.some((d) => d.keys.join(' ') === keys.join(' '))) continue;
		declared.push({ text: r.text, keys, where: r.where, how: r.how, ...(r.inLayer ? { inLayer: r.inLayer } : {}) });
	}
	return { declared, unread: [...new Set(unread)] };
}

async function pressOnce(browser: Browser, env: SideEnv, route: string, viewport: Viewport, keys: readonly string[]): Promise<Pressed> {
	const s = await session(browser, env, viewport);
	const origins = [new URL(env.origin).origin];
	try {
		await fresh(s.page, new URL(route, env.origin).href, s.inflight);
		const from = s.page.url();
		const before = await snapshot(s.page, origins);
		await pressKeys(s.page, keys);
		await quiet(s.page, s.inflight);
		const url = s.page.url();
		const { added, removed } = url === from ? stepDiff(before, await snapshot(s.page, origins)) : { added: [], removed: [] };
		return { from, url, added, removed };
	} catch (error) {
		return { from: '', url: '', added: [], removed: [], failed: (error as Error).message.split('\n')[0]!.slice(0, 160) };
	} finally {
		await s.close();
	}
}

/** The old half of a shortcuts row: what the old page declares, and each shortcut chosen from it pressed twice on the old page. */
export interface OldShortcuts {
	readonly viewport: string;
	readonly declared: ShortcutsRow['declared'];
	readonly unread: ShortcutsRow['unread'];
	readonly pressed: readonly { readonly shortcut: Declared; readonly olds: readonly Pressed[] }[];
}

const chosenOf = (declared: readonly Declared[]) => declared.filter((d) => !DESTRUCTIVE.test(d.where)).slice(0, MAX_SHORTCUTS);

/** `work` over `items`, AT_ONCE items at a time, in order. */
async function batched<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
	const out: R[] = [];
	for (let i = 0; i < items.length; i += AT_ONCE) out.push(...(await Promise.all(items.slice(i, i + AT_ONCE).map(work))));
	return out;
}

/** The old page alone: its declared shortcuts found, and each chosen one pressed on two fresh old pages at once, as a check presses them. */
export async function observeOldShortcuts(browser: Browser, env: SideEnv, route: string, viewport: Viewport): Promise<OldShortcuts> {
	const { declared, unread } = await discover(browser, env, route, viewport);
	const pressed = await batched(chosenOf(declared), async (shortcut) => ({ shortcut, olds: await Promise.all([env, env].map((e) => pressOnce(browser, e, route, viewport, shortcut.keys))) }));
	return { viewport: viewport.name, declared, unread, pressed };
}

/** The new side's half against a stored old half: each shortcut the old half pressed, pressed once on the new page. */
async function observeShortcutsAgainst(browser: Browser, env: SideEnv, route: string, viewport: Viewport, stored: OldShortcuts): Promise<ShortcutsRow> {
	const nexts = await batched(stored.pressed, (p) => pressOnce(browser, env, route, viewport, p.shortcut.keys));
	return { declared: stored.declared, unread: stored.unread, pressed: stored.pressed.map((p, i) => ({ shortcut: p.shortcut, olds: p.olds, next: nexts[i]! })) };
}

/** Discovers the old page's shortcuts, then presses each twice on old and once on new; with `stored`, the old half is that and only the new side is pressed. */
export async function observeShortcuts(browser: Browser, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, viewport: Viewport, stored?: OldShortcuts): Promise<ShortcutsRow> {
	if (stored) return observeShortcutsAgainst(browser, sides.new, route, viewport, stored);
	const { declared, unread } = await discover(browser, sides.old, route, viewport);
	const pressed = await batched(chosenOf(declared), async (shortcut) => {
		const [a, b, next] = await Promise.all([sides.old, sides.old, sides.new].map((env) => pressOnce(browser, env, route, viewport, shortcut.keys)));
		return { shortcut, olds: [a!, b!], next: next! };
	});
	return { declared, unread, pressed };
}
