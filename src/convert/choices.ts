import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Browser, Page, Request } from 'playwright';
import { openPage } from '../check/browser.ts';
import { captureEnv } from './capture-env.ts';
import { finishAnimations } from '../check/capture.ts';
import { loadPage } from '../check/infrastructure.ts';
import { VIEWPORTS } from '../check/types.ts';
import { settle, trackSettling } from './settle.ts';
import { attr, body, parseDocument, setAttr, textContent, walk, type Element as Tree } from './dom.ts';
import type { Reveal } from './reveal.ts';
import { lit, type Binding } from './tsrx.ts';
import type { Limit } from './limit.ts';
import { writeRecording } from './recording-file.ts';

/**
 * What choosing an option inside revealed content did on the old page: where the page went, what it copied, or, for a
 * Base UI Select, the value it gave the hidden form input beside the control and the text the trigger then showed (the
 * Root's items' label, which need not be the option's own text). No attribute of the option carries either.
 */
export interface Choice {
	readonly href?: string;
	readonly copied?: string;
	readonly value?: string;
	readonly shown?: string;
	/** What a menu item's trigger showed after it was chosen, when choosing changed only that (a version or team switcher). */
	readonly trigger?: TriggerShown;
	/** A message scroller it scrolled to a message (useMessageScroller's scrollToMessage), smoothly or at once. */
	readonly scrolled?: { readonly message: string; readonly smooth: boolean };
}

/** Options a library writes without a link (cmdk items, menu items), whose destination the old app's code computes. */
// In the list or menu the control opened: a menubar's own triggers are menuitems too.
const OPTION = '[cmdk-item], [role="listbox"] [role="option"]:not(a), [role="menu"] [role="menuitem"]:not(a)';

const isOption = (el: Tree) => el.tagName !== 'a' && (attr(el, 'cmdk-item') !== undefined || /^(option|menuitem)$/.test(attr(el, 'role') ?? ''));
/** What choosing `el` is recorded under: cmdk's data-value, else the option's text, as captureChoices reads it in the page. */
export const optionKey = (el: Tree): string => attr(el, 'data-value') ?? textContent(el).trim();

// A palette every page shows is parsed once, not once per page.
const shownByMarkup = new Map<string, string>();

/**
 * The options a reveal shows, by the keys their choices are recorded under. A control showing other options on another page
 * (a docs palette listing the components of the page's own library) is chosen again there; the same options, never.
 */
export function optionsShown(reveal: Reveal): string {
	const markup = createHash('sha256');
	for (const a of reveal.added) markup.update(a.html).update('\0');
	const key = markup.digest('hex');
	let shown = shownByMarkup.get(key);
	if (shown === undefined) {
		const keys = reveal.added.flatMap((a) => [...walk(body(parseDocument(`<body>${a.html}</body>`)))].filter(isOption).map(optionKey));
		shown = createHash('sha256').update(JSON.stringify(keys)).digest('hex').slice(0, 8);
		shownByMarkup.set(key, shown);
	}
	return shown;
}

/** A cmdk item whose choosing went somewhere on the old page names that address, which the cmdk part goes to when it is chosen. */
export function markChosenHref(el: Tree, chosen: Readonly<Record<string, Choice>> | undefined): void {
	const href = chosen && attr(el, 'cmdk-item') !== undefined ? chosen[optionKey(el)]?.href : undefined;
	if (href !== undefined) setAttr(el, 'data-mm-href', href);
}

const MAX_OPTIONS = 800;

// What a page shows and holds, to tell a page put back after a choice from the one a fresh load gave: the document
// without the scripts, styles and resource hints a framework adds as it loads code, form values, storage, scroll and address.
const stateOf = (page: Page) =>
	page.evaluate(() => {
		const root = document.documentElement.cloneNode(true) as HTMLElement;
		// React Aria's live region and an emptied Base UI portal stay behind a closed layer, and show nothing.
		for (const el of root.querySelectorAll('script, style, link, noscript, [data-live-announcer], [data-base-ui-portal]:empty')) el.remove();
		// A scroll lock lifted leaves an empty style attribute behind, which shows nothing.
		for (const el of [root, ...root.querySelectorAll('[style=""]')]) if (el.getAttribute('style') === '') el.removeAttribute('style');
		const values = [...document.querySelectorAll('input, textarea, select')].map((el) => (el instanceof HTMLInputElement ? `${el.value}|${el.checked}` : (el as HTMLTextAreaElement | HTMLSelectElement).value));
		const stored = (s: Storage) => Object.keys(s).sort().map((k) => `${k}=${s.getItem(k)}`);
		const text = JSON.stringify([root.outerHTML, document.title, values, stored(localStorage), stored(sessionStorage), document.cookie, scrollX, scrollY, location.href, (window as unknown as { __mmDrawn?: number }).__mmDrawn ?? 0]);
		let hash = 0x811c9dc5;
		for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
		return hash >>> 0;
	});

// The state each page's last fresh load had before its control was opened, and the document that load made.
const loaded = new WeakMap<Page, { state: number; doc: string; selected?: string }>();

async function openOn(page: Page, origin: string, route: string, path: readonly number[]): Promise<boolean> {
	await loadPage(page, new URL(route, origin).href);
	await settle(page, 400);
	const doc = await page.evaluate((token) => {
		const w = window as unknown as { __mmCopied?: string[]; __mmWent?: string[]; __mmDoc?: string };
		w.__mmCopied = [];
		w.__mmWent = [];
		w.__mmDoc = token;
		// The seeded randomness a choice drew from moves on: the next choice on this page would draw what a fresh load does not.
		const drawn = w as unknown as { __mmDrawn: number };
		drawn.__mmDrawn = 0;
		const counted = <A extends unknown[], R>(own: (...a: A) => R) => function (this: unknown, ...a: A): R {
			drawn.__mmDrawn++;
			return own.apply(this, a);
		};
		Math.random = counted(Math.random);
		const proto = Object.getPrototypeOf(crypto) as Crypto;
		for (const name of ['getRandomValues', 'randomUUID'] as const) if (typeof proto[name] === 'function') Object.defineProperty(proto, name, { value: counted(proto[name] as (...a: unknown[]) => unknown), writable: true, configurable: true });
		Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t: string) => (w.__mmCopied!.push(t), Promise.resolve()), write: () => Promise.resolve(), readText: () => Promise.resolve('') } });
		// A router sent to the address the page is already at replaces the history entry: the address alone shows no move.
		for (const name of ['pushState', 'replaceState'] as const) {
			const own = history[name];
			history[name] = function (this: History, data: unknown, unused: string, url?: string | URL | null) {
				if (url != null) w.__mmWent!.push(new URL(url, location.href).href);
				return own.call(this, data, unused, url);
			};
		}
		return w.__mmDoc;
	}, randomUUID());
	const entry: { state: number; doc: string; selected?: string } = { state: await stateOf(page), doc };
	loaded.set(page, entry);
	const opened = await openTrigger(page, path);
	// The option a select shows chosen on a fresh load, which choosing again puts the page back.
	const selected = await page.evaluate((option) => document.querySelector(`:is(${option})[aria-selected="true"]`)?.textContent?.trim(), OPTION).catch(() => undefined);
	if (selected) entry.selected = selected;
	return opened;
}

async function openTrigger(page: Page, path: readonly number[]): Promise<boolean> {
	const trigger = await page.evaluateHandle((p) => {
		let el: Element | undefined = document.body;
		for (const i of p) el = el?.children[i];
		return el ?? null;
	}, path);
	const el = trigger.asElement();
	if (!el) return false;
	await el.evaluate((e) => ((window as unknown as { __mmTrigger?: Element }).__mmTrigger = e)).catch(() => {});
	await el.click({ timeout: 2000 }).catch(() => {});
	// A loaded page slow to answer its trigger shows its options later than 400 ms: they are waited for, a while.
	const clicked = Date.now();
	await page.locator(OPTION).first().waitFor({ state: 'attached', timeout: 3000 }).catch(() => {});
	await settle(page, 400 - (Date.now() - clicked));
	await finishAnimations(page).catch(() => {});
	return true;
}

/**
 * Opens the control again for the next option: on the same document when the choice left it as the fresh load had it (a
 * client router's move taken back first), else on a fresh load. Choosing on a page put back records what a fresh one would.
 */
const backFails = new WeakSet<Page>();

async function reopenOn(page: Page, origin: string, route: string, path: readonly number[], before: string, listbox: boolean): Promise<boolean> {
	const fresh = loaded.get(page);
	const putBack = async () => {
		// A closed layer hands focus back to its trigger; a fresh load has nothing focused.
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()).catch(() => {});
		await settle(page, 500);
		await finishAnimations(page).catch(() => {});
		return page.url() === before && (await stateOf(page).catch(() => undefined)) === fresh!.state;
	};
	const same = fresh && (await page.evaluate((doc) => (window as unknown as { __mmDoc?: string }).__mmDoc === doc, fresh.doc).catch(() => false));
	const moved = page.url() !== before;
	// A router whose page differs after Back (Next.js re-renders it) is not taken back again on this page.
	if (fresh && same && !(moved && backFails.has(page))) {
		if (moved) {
			await page.evaluate(() => history.back()).catch(() => {});
			await page.waitForURL(before, { timeout: 3000 }).catch(() => {});
		}
		if (await putBack()) return openTrigger(page, path);
		if (moved) backFails.add(page);
		// A select keeps the value chosen: choosing the one it loaded with puts it back.
		if (listbox && fresh.selected !== undefined && (await openTrigger(page, path))) {
			await page.locator(OPTION).filter({ hasText: fresh.selected }).first().click({ timeout: 2000 }).catch(() => {});
			await settle(page, 500);
			if (await putBack()) return openTrigger(page, path);
		}
	}
	return openOn(page, origin, route, path);
}

/**
 * The requests a page has open, and when the last one ended. A request the page's document had open when a new document
 * replaced it (a link's data fetched ahead, a client router's code, then a full load) gets no end from the browser: it is
 * dropped once the new document has loaded, so it is not waited for. Measured (PR #1023's pipeline runs 48866322826 and
 * 48877891808): choosing an option that loads a new document left the old one's fetches and scripts open for the whole
 * 15 s, and the recording failed.
 */
function requestsOf(page: Page): { readonly open: Set<Request>; readonly started: Map<Request, number>; ended: number; count: number } {
	const seen = { open: new Set<Request>(), started: new Map<Request, number>(), ended: 0, count: 0 };
	// Requests are numbered in the order they start; `replaced` is the number the next request would have had when the main
	// frame's next document answered: everything started before it belongs to a document that answer replaces.
	const order = new Map<Request, number>();
	let next = 0;
	let replaced = 0;
	page.on('request', (r) => {
		seen.count++;
		seen.open.add(r);
		seen.started.set(r, Date.now());
		order.set(r, next++);
	});
	page.on('response', (response) => {
		const r = response.request();
		if (r.isNavigationRequest() && r.frame() === page.mainFrame() && (response.status() < 300 || response.status() >= 400)) replaced = next;
	});
	page.on('domcontentloaded', () => {
		for (const r of seen.open) if ((order.get(r) ?? next) < replaced && !r.isNavigationRequest()) end(r);
	});
	const end = (r: Request) => {
		seen.started.delete(r);
		order.delete(r);
		if (seen.open.delete(r)) seen.ended = Date.now();
	};
	page.on('requestfinished', end);
	page.on('requestfailed', end);
	return seen;
}

/** What loads a page's next address: the document, and the data and code a client router fetches before it moves there. */
const dbgPrio = new WeakMap<Page, Map<string, string>>();
const LOADS_NEXT = new Set(['document', 'fetch', 'xhr', 'script']);

/** How long a choice may take to reach where it goes, a client router's fetches and redirects included. */
export const CHOICE_SETTLE_MS = 15_000;

/** At most this long for a choice that looks at rest to show it is still in the page as well. */
const STILL_CAP_MS = 2000;

/**
 * What choosing an option started is read once it has come to rest: the address has not changed for 300 ms and nothing
 * it started loading (the document, a client router's data and code) is still open. So an option is read at its final
 * address, after a router's redirect, however long the old site took to answer. Read after a fixed 5 s instead, two
 * recordings of one palette differed: an option's address missing in one (its router still fetching), and one option at
 * /docs/typeset in one and at /docs/components/aria/typography, where that redirects, in the other (scratch run
 * 48678995032). Returns undefined once at rest, or, when it is still moving or loading after CHOICE_SETTLE_MS, what was:
 * the address it stood at and each request still open, with its kind and how long it had been open.
 */
async function afterChoosing(page: Page, requests: ReturnType<typeof requestsOf>, earlier: ReadonlySet<Request>): Promise<string | undefined> {
	await settle(page, 500);
	const deadline = Date.now() + CHOICE_SETTLE_MS;
	const busy = () => [...requests.open].some((r) => !earlier.has(r) && LOADS_NEXT.has(r.resourceType())) || Date.now() - requests.ended < 150;
	// Every option waits the 300 ms, one that has not moved yet too: settle returns once the page is still, which a client
	// router's navigation can be for a while before it changes the address. Read at once when the address had not moved,
	// two recordings of one palette made from nothing differed: an option's /docs/changelog missing in one (run 48911506289).
	let url = page.url();
	let since = Date.now();
	while (Date.now() < deadline) {
		if (page.url() !== url) {
			url = page.url();
			since = Date.now();
		}
		if (!busy() && Date.now() - since >= 300) {
			// At rest by its requests and address, the page may still be working toward the move: a router that has its data
			// works it into the next page before it asks for that page's code, and on a busy machine that took past 300 ms with
			// nothing loading. Two recordings of / from nothing differed so: Components Calendar's address missing in one
			// (record-twice, run 48938512625), seven such misses in scratch run 48945837087. Read once the page itself is still
			// too (no scheduled work, timer or frame pending, the document unchanged) and nothing more started meanwhile.
			const count = requests.count;
			await settle(page, STILL_CAP_MS);
			if (requests.count === count && page.url() === url && !busy()) return undefined;
			continue;
		}
		// The address and the requests are read from events this process already has: no call to the browser is needed to wait.
		await sleep(50);
	}
	const now = Date.now();
	const open = [...requests.open].filter((r) => !earlier.has(r) && LOADS_NEXT.has(r.resourceType())).map((r) => `${r.resourceType()} ${r.url()} open ${now - (requests.started.get(r) ?? now)} ms prio=${dbgPrio.get(page)?.get(r.url()) ?? '?'}`);
	return `at ${page.url()}${Date.now() - since < 300 ? `, moved ${now - since} ms ago` : ''}; ${open.length ? `still open: ${open.join(', ')}` : `a request ended ${now - requests.ended} ms ago`}`;
}

// Base UI's Select.Root renders its hidden input right after its trigger; Select.Value shows the chosen item's label.
const chosenOf = (page: Page, path: readonly number[]) =>
	page.evaluate((p) => {
		let el: Element | undefined = document.body;
		for (const i of p) el = el?.children[i];
		if (el?.getAttribute('role') !== 'combobox') return {};
		const next = el.nextElementSibling;
		const value = next instanceof HTMLInputElement && next.getAttribute('aria-hidden') === 'true' ? next.value : undefined;
		const shown = (el.querySelector('[data-slot="select-value"]') ?? el).textContent?.trim();
		return { ...(value !== undefined ? { value } : {}), ...(shown ? { shown } : {}) };
	}, path);

// What a menu's trigger shows: each element's own text (outside SVG, by its place among the trigger's elements, the
// trigger 0) and each outermost SVG's markup. The trigger is the element openTrigger clicked (Radix's focus guards go
// in front of the body's children once a menu opens, so a path no longer finds it).
const triggerShown = (page: Page, inMenu = false) =>
	page
		.evaluate((inMenu) => {
			const el = (window as unknown as { __mmTrigger?: Element }).__mmTrigger;
			if (!el?.isConnected || (inMenu && !document.querySelector('[role="menu"]'))) return undefined;
			const elements = [el, ...el.querySelectorAll('*')].filter((e) => !e.closest('svg'));
			const text = elements.flatMap((e, i) => {
				const own = [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.nodeValue ?? '').join('');
				return own.trim() ? [[i, own] as [number, string]] : [];
			});
			const svg = [...el.querySelectorAll('svg')].filter((v) => !v.parentElement?.closest('svg')).map((v) => v.outerHTML);
			return { text, svg };
		}, inMenu)
		.catch(() => undefined);
// Where each message scroller's viewport stands (run in the page).
const scrollTops = () => [...document.querySelectorAll('[data-slot="message-scroller-viewport"]')].map((v) => v.scrollTop);

// The message a scroller the choice moved stands at, at the top of its view, and whether it got there over frames (run in the page).
function scrolledTo({ tops, early }: { tops: number[]; early: number[] }): { message: string; smooth: boolean } | undefined {
	const viewports = [...document.querySelectorAll<HTMLElement>('[data-slot="message-scroller-viewport"]')];
	const i = viewports.findIndex((v, k) => Math.abs(v.scrollTop - (tops[k] ?? 0)) > 1);
	const viewport = viewports[i];
	if (!viewport) return undefined;
	const top = viewport.getBoundingClientRect().top;
	const items = [...viewport.querySelectorAll<HTMLElement>('[data-message-id]')];
	const at = items.reduce<HTMLElement | undefined>((best, item) => (!best || Math.abs(item.getBoundingClientRect().top - top) < Math.abs(best.getBoundingClientRect().top - top) ? item : best), undefined);
	const message = at?.dataset.messageId;
	if (!message) return undefined;
	const mid = early[i] ?? tops[i] ?? 0;
	return { message, smooth: Math.abs(mid - (tops[i] ?? 0)) > 1 && Math.abs(mid - viewport.scrollTop) > 1 };
}

// Options past this many are chosen on further pages at once, each page starting from the control opened afresh.
const OPTIONS_PER_PAGE = 20;

/**
 * Chooses, once per control, every option its revealed content offers without a link, and records where each sent the
 * page or what it copied, keyed by the option's value (cmdk's data-value) or its text. Each page it opens runs under `limit`.
 */
export async function captureChoices(browser: Browser, origin: string, route: string, reveal: Reveal, dir: string, log: (line: string) => void = () => {}, limit: Limit = (task) => task(), scrollers = false): Promise<Record<string, Choice>> {
	const listbox = reveal.added.some((a) => a.html.includes('data-base-ui-portal') && a.html.includes('role="listbox"'));
	// shown5: menu choices also record the text and SVGs their trigger shows after; .scroll: on a page with a message scroller, where an option scrolled it.
	const file = join(dir, `${reveal.key.replace(/[^\w-]/g, '_')}${listbox ? `-${createHash('sha256').update(route).digest('hex').slice(0, 8)}.chosen` : `-${optionsShown(reveal)}.shown5`}${scrollers ? '.scroll' : ''}.json`);
	const cached = await readFile(file, 'utf8').then((t) => JSON.parse(t) as Record<string, Choice>, () => undefined);
	if (cached) return cached;
	const viewport = VIEWPORTS.find((v) => v.name === reveal.viewport) ?? VIEWPORTS[0]!;
	let failure: string | undefined;
	let unsettled: string | undefined;
	// What an option left its menu's trigger showing when that was what it showed already (the switcher's current item).
	const kept = new Map<string, TriggerShown>();
	const choose = async (page: Page, keys: readonly string[]): Promise<Record<string, Choice>> => {
		const out: Record<string, Choice> = {};
		const requests = requestsOf(page);
		try {
			for (const key of keys) {
				if (key in out) continue;
				const before = page.url();
				const byValue = page.locator(`[cmdk-item][data-value="${key.replace(/["\\]/g, '\\$&')}"]`).first();
				const target = (await byValue.count()) ? byValue : page.locator(OPTION).filter({ hasText: key }).first();
				const earlier = new Set(requests.open);
				const triggerBefore = listbox ? undefined : await triggerShown(page, true);
				const ownLabel = triggerBefore === undefined ? '' : await target.evaluate((e) => {
					const copy = e.cloneNode(true) as Element;
					for (const k of copy.querySelectorAll('kbd, [data-slot$="shortcut"]')) k.remove();
					return (copy.textContent ?? '').trim();
				}).catch(() => '');
				requests.ended = 0;
				await page.evaluate(() => {
					const w = window as unknown as { __mmCopied?: string[]; __mmWent?: string[] };
					w.__mmCopied = [];
					w.__mmWent = [];
				});
				const tops = scrollers ? await page.evaluate(scrollTops) : [];
				if (process.env.SCRATCH_DEBUG) await page.evaluate(() => {
					const w = window as unknown as { __dbgClick?: string[] };
					w.__dbgClick = [];
					for (const type of ['pointerdown', 'click']) document.addEventListener(type, (e) => { const t = e.target as Element; w.__dbgClick!.push(`${type}:${t.localName}[${t.getAttribute('data-value') ?? t.closest('[cmdk-item]')?.getAttribute('data-value') ?? (t.textContent ?? '').trim().slice(0, 30)}]`); }, { capture: true, once: true });
				}).catch(() => {});
				const dbgT0 = Date.now();
				const dbgReqs: string[] = [];
				if (process.env.SCRATCH_DEBUG && !dbgPrio.has(page)) {
					const m = new Map<string, string>();
					dbgPrio.set(page, m);
					const cdp = await page.context().newCDPSession(page);
					const ids = new Map<string, string>();
					cdp.on('Network.requestWillBeSent', (e: { requestId: string; request: { url: string; initialPriority: string } }) => { ids.set(e.requestId, e.request.url); m.set(e.request.url, `${e.request.initialPriority} queued`); });
					cdp.on('Network.requestWillBeSentExtraInfo', (e: { requestId: string }) => { const u = ids.get(e.requestId); if (u) m.set(u, (m.get(u) ?? '').replace('queued', 'sent')); });
					cdp.on('Network.responseReceived', (e: { requestId: string }) => { const u = ids.get(e.requestId); if (u) m.set(u, (m.get(u) ?? '').replace(/queued|sent/, 'answered')); ids.delete(e.requestId); });
					await cdp.send('Network.enable');
				}
				const dbgOnReq = (r: Request) => dbgReqs.push(`${Date.now() - dbgT0}ms ${r.resourceType()} ${r.url().slice(0, 90)}`);
				if (process.env.SCRATCH_DEBUG) page.on('request', dbgOnReq);
				const dbgNav = (f: unknown) => dbgReqs.push(`${Date.now() - dbgT0}ms framenavigated ${page.url()}`);
				if (process.env.SCRATCH_DEBUG) page.on('framenavigated', dbgNav);
				// A click that cannot land (the list still opening under something) chose nothing: tried once more on a fresh load.
				if (!(await target.click({ timeout: 2000 }).then(() => true, () => false)) && !((await openOn(page, origin, route, reveal.path)) && (await target.click({ timeout: 5000 }).then(() => true, () => false)))) {
					failure ??= `could not choose ${key}`;
					await openOn(page, origin, route, reveal.path);
					continue;
				}
				const early = scrollers ? await page.waitForTimeout(40).then(() => page.evaluate(scrollTops)) : [];
				// An option still on its way after CHOICE_SETTLE_MS fails the recording, which is then not kept: a choice recorded
				// before it arrived would name no address, or one it only passed through.
				const unrested = await afterChoosing(page, requests, earlier);
				if (unrested) throw new Error(`choosing ${key} on ${route}: still moving or loading after ${CHOICE_SETTLE_MS / 1000} s (${unrested})`);
				const scrolled = scrollers ? await page.evaluate(scrolledTo, { tops, early }) : undefined;
				const { copied, went } = await page.evaluate(() => {
					const w = window as unknown as { __mmCopied?: string[]; __mmWent?: string[] };
					return { copied: w.__mmCopied?.at(-1), went: w.__mmWent?.at(-1) };
				});
				const after = page.url();
				const chosen = listbox && after === before ? await chosenOf(page, reveal.path) : {};
				const moved = after !== before || went === before;
				const triggerAfter = moved || copied !== undefined || triggerBefore === undefined ? undefined : await triggerShown(page);
				const triggerChanged = triggerAfter !== undefined && JSON.stringify(triggerAfter) !== JSON.stringify(triggerBefore);
				if (process.env.SCRATCH_DEBUG) {
					const dbg = await page.evaluate(() => (window as unknown as { __dbgClick?: string[] }).__dbgClick).catch(() => undefined);
					console.error(`SCRATCH choice ${key} ms=${Date.now() - dbgT0} before=${before} after=${after} went=${went} copied=${copied} events=${JSON.stringify(dbg)} moved=${moved}`);
					if (!moved && copied === undefined && key.includes(' ')) {
						await sleep(5000);
						const late = await page.evaluate(() => (window as unknown as { __mmWent?: string[] }).__mmWent).catch(() => undefined);
						console.error(`SCRATCH late ${key} url5s=${page.url()} went5s=${JSON.stringify(late)} reqs=${JSON.stringify(dbgReqs)}`);
					}
					page.off('request', dbgOnReq);
					page.off('framenavigated', dbgNav);
				}
				out[key] = moved ? { href: new URL(after).pathname + new URL(after).search + new URL(after).hash } : copied !== undefined ? { copied } : triggerChanged ? { trigger: triggerAfter } : scrolled ? { scrolled } : chosen;
				// Only the item the trigger names is the current one; another that changes nothing (Add team) is not.
				if (triggerAfter !== undefined && !triggerChanged && ownLabel !== '' && triggerAfter.text.map(([, t]) => t).join(' ').includes(ownLabel)) kept.set(key, triggerAfter);
				if (triggerChanged || moved || copied !== undefined || !(await target.isVisible().catch(() => false))) await reopenOn(page, origin, route, reveal.path, before, listbox);
			}
		} catch (error) {
			const message = (error as Error).message.split('\n')[0] ?? '';
			failure ??= message;
			if (message.includes('still moving or loading')) unsettled ??= message;
		}
		return out;
	};
	const session = async <T>(use: (page: Page) => Promise<T>): Promise<T> => {
		const { context, page } = await openPage(browser, captureEnv(origin), viewport);
		await trackSettling(context);
		try {
			return await use(page);
		} finally {
			await context.close().catch(() => {});
		}
	};
	// One control's options are recorded or not; a control the page no longer has where it was is skipped. The first page
	// reads the options and chooses the first of them; the rest are chosen on further pages as soon as they are known.
	let known!: (keys: readonly string[] | undefined) => void;
	const keysRead = new Promise<readonly string[] | undefined>((done) => (known = done));
	const first = limit(() =>
		session(async (page) => {
			try {
				if (!(await openOn(page, origin, route, reveal.path))) return void known(undefined);
				const found = await page.evaluate((selector) => [...document.querySelectorAll(selector)].map((o) => o.getAttribute('data-value') ?? (o.textContent ?? '').trim()), OPTION);
				const keys = [...new Set(found.slice(0, MAX_OPTIONS))];
				known(keys);
				return choose(page, keys.slice(0, OPTIONS_PER_PAGE));
			} catch (error) {
				failure ??= (error as Error).message.split('\n')[0];
				known([]);
				return {};
			}
		}),
	);
	first.catch(() => known([]));
	const keys = await keysRead;
	const rest: string[][] = [];
	for (let i = OPTIONS_PER_PAGE; i < (keys?.length ?? 0); i += OPTIONS_PER_PAGE) rest.push(keys!.slice(i, i + OPTIONS_PER_PAGE));
	const [own, ...more] = await Promise.all([first, ...rest.map((chunk) => limit(() => session(async (page) => ((await openOn(page, origin, route, reveal.path).catch(() => false)) ? choose(page, chunk) : {}))))]);
	if (!keys) return {};
	const out: Record<string, Choice> = Object.assign({}, own, ...more);
	// An item that showed what the trigger shows on load shows it again once another item was chosen.
	if (Object.values(out).some((c) => c.trigger !== undefined)) for (const [key, html] of kept) if (!Object.keys(out[key] ?? {}).length) out[key] = { trigger: html };
	if (unsettled) throw new Error(unsettled);
	log(failure === undefined ? `choices of ${reveal.key} on ${route}: ${Object.keys(out).length} options` : `choices of ${reveal.key} on ${route}: not recorded (${failure})`);
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(out));
	return out;
}

/** A trigger's text as [element, text] pairs (elements outside SVG by their place, the trigger 0), and its SVGs' markup. */
export interface TriggerShown {
	readonly text: readonly (readonly [number, string])[];
	readonly svg: readonly string[];
}

/**
 * A menu item whose choosing copied text on the old page (a data table row's "Copy payment ID"): its click writes the same
 * text, as the old page's handler did, a refusal (no clipboard permission) left to surface as it did there.
 */
export function copyBinding(el: Tree, choices: Readonly<Record<string, Choice>> | undefined): Binding | undefined {
	if (!choices || !/^menuitem/.test(attr(el, 'role') ?? '')) return undefined;
	const copied = choices[textContent(el).trim()]?.copied;
	return copied === undefined ? undefined : { extra: [`onClick={() => { void navigator.clipboard.writeText(${lit(copied)}); }}`] };
}

/** A menu item whose choosing scrolled a message scroller to a message on the old page: its click scrolls there too. */
export function scrollBinding(el: Tree, choices: Readonly<Record<string, Choice>> | undefined): Binding | undefined {
	if (!choices || !/^menuitem/.test(attr(el, 'role') ?? '')) return undefined;
	const scrolled = choices[textContent(el).trim()]?.scrolled;
	return scrolled ? { extra: [`onClick={() => scrollToMessage(${lit(scrolled.message)}, ${lit(scrolled.smooth ? 'smooth' : 'auto')})}`] } : undefined;
}
