import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { openPage } from '../check/browser.ts';
import { captureEnv } from './capture-env.ts';
import { finishAnimations } from '../check/capture.ts';
import { atRest } from './settle.ts';
import { loadPage } from '../check/infrastructure.ts';
import { documentWords, reachedWords } from './reached-words.ts';
import { LATE_MARKS_MS, type InsideAt } from './reveal.ts';
import { VIEWPORTS, type Viewport } from '../check/types.ts';
import { attr, elementChildren, setAttr, walk, type Element as Tree } from './dom.ts';
import { writeRecording } from './recording-file.ts';

/** A control as the old page showed it in one state: its attributes and its children's markup. */
export interface ToggleState {
	readonly attrs: Readonly<Record<string, string>>;
	readonly inner: string;
}

/**
 * A control the old page switches between two states in place (a checkbox, a switch, a pressed toggle) or a group of
 * which one is chosen (radios): each control's markup in each state, captured by using it, so Markless state renders
 * the states and nothing is written to the DOM by hand.
 */
export interface ToggleGroup {
	/** `toggle`: each control on and off by itself; `radio`: one chosen at a time. */
	readonly kind: 'toggle' | 'radio';
	/** Choosing the chosen radio again clears the group (a single-choice toggle group). */
	readonly clears?: boolean;
	/**
	 * The radios whose tap also opens something beside the choice (a phone toolbar's tool and its popover): tapped again
	 * while chosen, the radio stays chosen and what it opened goes. Their dependents record the choice as it stays
	 * (`"0"`), and, where they differ, the choice with that open as `"open0"`.
	 */
	readonly opens?: readonly number[];
	readonly controls: readonly {
		/** The control's tag, data-slot and text, and which element with them it is in document order. */
		readonly sig: string;
		readonly nth: number;
		readonly role: string;
		/** Its state when the page loaded: on, or the chosen radio. */
		readonly initial: boolean;
		readonly on: ToggleState;
		/** Its markup while what its tap opened is open, when that differs from `on` (an `aria-expanded`). */
		readonly open?: ToggleState;
		/** Its markup at load when the page showed it mixed (a select-all box): the page never shows that state again once used. */
		readonly mixed?: ToggleState;
		readonly off: ToggleState;
	}[];
	/**
	 * Elements outside the controls whose markup follows the group's state (a caption naming the chosen value), by
	 * signature and occurrence at load, with their markup in each state: `on`/`off` for a toggle, a radio's index, or
	 * `-1` for a cleared group.
	 */
	readonly dependents?: readonly Dependent[];
}

/** A dependent in one state; `held` when the group's states add, remove or replace its children. */
export interface DependentState extends ToggleState {
	/** Its element children in order: a number is the child it held when recording began, by position; a string, the markup of one added since. */
	readonly held?: readonly (number | string)[];
}

export interface Dependent {
	readonly sig: string;
	readonly nth: number;
	readonly states: Readonly<Record<string, DependentState>>;
	/** The tags of the element children it held when recording began, which `held` numbers, when its children follow the state. */
	readonly loaded?: readonly string[];
	/** Where it is inside markup the state this one continues from inserted, when the page as loaded does not hold it. */
	readonly inside?: InsideAt;
	/** Where it is inside the popover the state opened before its steps: which element that opening added (focus guards left out) and the path below it. */
	readonly inLayer?: { readonly top: number; readonly path: readonly number[]; readonly tag: string };
	/** Where it is inside what the state this one continues from added at the end of the body: which of that state's `layers` and the path below its top element. */
	readonly inBody?: { readonly layer: number; readonly path: readonly number[]; readonly tag: string };
}

export interface ToggleCapture {
	readonly route: string;
	readonly groups: readonly ToggleGroup[];
	readonly skipped: readonly string[];
	/** Controls the page visibly switched that using twice did not put back: the capture is incomplete, so it is never stored. */
	readonly unrecorded?: readonly string[];
	/** The class and id words the document held after a use that it did not hold at load (documentWords), less those the settled document holds (reachedWords). */
	readonly reached?: readonly string[];
}

const UNRESTORED = 'using it twice did not restore it';

/** Why a route's toggle capture fails, naming the controls the page switched that were not recorded; none when it is whole. */
export function unrecordedToggles(capture: Pick<ToggleCapture, 'route' | 'unrecorded'>): string | undefined {
	return capture.unrecorded?.length ? `capture incomplete: ${capture.unrecorded.join(', ')}, so the page's state for them is missing` : undefined;
}

/**
 * Waits, at most LATE_MARKS_MS, until each element matching `selector` that the settled document (capturePage's, at
 * this viewport) holds shows here as it does there: a client wires its controls after load (Base UI's aria-labelledby,
 * React Aria dropping a describedby with no target), and a control used before then is read in a state it never returns to.
 */
async function awaitSettled(page: Page, settled: string, selector: string): Promise<void> {
	const until = Date.now() + LATE_MARKS_MS;
	for (;;) {
		const unsettled = await page.evaluate(
			([html, selector]) => {
				const transient = /^(tabindex|data-(hovered|pressed|focused|focus-visible|focus-visible-within|focus-within|highlighted))$/;
				const value = (n: Element, a: Attr) => (a.name === 'style' && n instanceof HTMLElement ? n.style.cssText : a.value);
				const canon = (n: Node): string => {
					if (n.nodeType === Node.TEXT_NODE) return n.textContent ?? '';
					if (!(n instanceof Element)) return '';
					const attrs = [...n.attributes].filter((a) => !transient.test(a.name)).map((a) => `${a.name}=${value(n, a)}`).sort().join(' ');
					return `<${n.tagName.toLowerCase()} ${attrs}>${[...n.childNodes].map(canon).join('')}</>`;
				};
				const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
				const controls = (doc: Document) => {
					const counts = new Map<string, number>();
					const out = new Map<string, string>();
					for (const el of doc.body.querySelectorAll(selector)) {
						if (el.closest('template')) continue;
						const sig = sigOf(el);
						const n = counts.get(sig) ?? 0;
						counts.set(sig, n + 1);
						out.set(`${sig}#${n}`, canon(el));
					}
					return out;
				};
				const want = controls(new DOMParser().parseFromString(html, 'text/html'));
				const have = controls(document);
				return [...want].filter(([k, v]) => have.has(k) && have.get(k) !== v).map(([k]) => k);
			},
			[settled, selector] as const,
		);
		if (!unsettled.length || Date.now() >= until) return;
		await page.waitForTimeout(200);
	}
}

// Controls that switch state in place, outside menus and listboxes (those are portaled layers, captured as reveals).
// React Aria's Checkbox, Switch and Radio are a label around a visually hidden input: the label is the control.
const SELECTOR = '[role="checkbox"], [role="switch"], [role="radio"], button[aria-pressed], label[data-rac]:has(input[type="checkbox"]), label[data-rac]:has(input[type="radio"])';

// Buttons a site marks as the chosen one of their kind by an attribute alone, no ARIA (a file tree's active file:
// SidebarMenuButton's isActive): one carries data-active="true", the others data-active="false". A group is the buttons
// so marked under the highest ancestor of a chosen one that holds no other chosen one; a member is one whose press moves
// the mark to it (captureToggles tries each), so a list whose mark never moves (a fixed current item) is no choice.
const MARKED = 'button[data-active]';

// The selectors are part of the key: controls they did not find before are captured again.
const key = (route: string) => createHash('sha256').update(`toggles:${route}|${SELECTOR}|${MARKED}|dependents|choice|opens|own`).digest('hex').slice(0, 16);

interface Found {
	readonly id: number;
	readonly sig: string;
	readonly nth: number;
	readonly role: string;
	/** The radio group's id, for radios, or the group a pressed toggle or a marked button sits in. */
	readonly group?: number;
	readonly visible: boolean;
}

async function find(page: Page): Promise<Found[]> {
	return page.evaluate(([selector, marker]) => {
		const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
		const counts = new Map<string, number>();
		const order = new Map<Element, number>();
		for (const el of document.body.querySelectorAll('*')) {
			if (el.closest('template')) continue;
			const sig = sigOf(el);
			const n = counts.get(sig) ?? 0;
			counts.set(sig, n + 1);
			order.set(el, n);
		}
		const w = window as unknown as { __mmToggles: Element[] };
		w.__mmToggles = [];
		const groups = new Map<Element, number>();
		const out = [];
		for (const el of document.body.querySelectorAll(selector)) {
			if (el.closest('template, [role="menu"], [role="listbox"], [cmdk-root], [data-mm-layer]')) continue;
			if (el.matches('input') && el.closest('label[data-rac]')) continue;
			if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true' || el.hasAttribute('data-disabled')) continue;
			const rect = el.getBoundingClientRect();
			const style = getComputedStyle(el);
			const visible = rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.pointerEvents !== 'none';
			const input = el.matches('label[data-rac]') ? el.querySelector('input') : null;
			const role = input ? (input.getAttribute('role') ?? input.type) : (el.getAttribute('role') ?? 'pressed');
			let group: number | undefined;
			// Pressed toggles in one group may be one choice (a single-choice ToggleGroup); captureToggles tries.
			const holder = role === 'radio' ? (el.closest('[role="radiogroup"]') ?? el.closest('[role="group"]') ?? el.parentElement!) : role === 'pressed' ? el.closest('[role="group"]') : null;
			if (holder) {
				if (!groups.has(holder)) groups.set(holder, groups.size);
				group = groups.get(holder);
			}
			out.push({ id: w.__mmToggles.length, sig: sigOf(el), nth: order.get(el) ?? 0, role, ...(group !== undefined ? { group } : {}), visible });
			w.__mmToggles.push(el);
		}
		const marked = [...document.body.querySelectorAll(marker)].filter((el) => !el.matches(selector) && !el.closest('template, [role="menu"], [role="listbox"], [cmdk-root], [data-mm-layer]') && !el.hasAttribute('disabled'));
		const chosen = marked.filter((el) => el.getAttribute('data-active') === 'true');
		for (const one of chosen) {
			let holder: Element = one;
			for (let up = one.parentElement; up && up !== document.body && !chosen.some((o) => o !== one && up!.contains(o)); up = up.parentElement) holder = up;
			if (holder === one) continue;
			const group = groups.size;
			groups.set(holder, group);
			for (const el of marked.filter((m) => holder.contains(m))) {
				const rect = el.getBoundingClientRect();
				out.push({ id: w.__mmToggles.length, sig: sigOf(el), nth: order.get(el) ?? 0, role: 'marked', group, visible: rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility !== 'hidden' });
				w.__mmToggles.push(el);
			}
		}
		return out;
	}, [SELECTOR, MARKED] as const);
}

async function stateOf(page: Page, id: number): Promise<ToggleState & { on: boolean; mixed: boolean }> {
	return page.evaluate(([id, marker]) => {
		const el = (window as unknown as { __mmToggles: Element[] }).__mmToggles[id]!;
		// A style attribute as the CSSOM writes it: React's server markup and its later writes spell it differently.
		const value = (n: Element, a: Attr) => (a.name === 'style' && n instanceof HTMLElement ? n.style.cssText : a.value);
		// React Aria's hover, press and focus states follow the pointer and focus, not the control's state (its port writes them).
		const kept = (n: Element, a: Attr) => !(/^data-(hovered|pressed|focused|focus-visible|focus-visible-within)$/.test(a.name) && (n.hasAttribute('data-rac') || n.hasAttribute('data-react-aria-pressable')));
		const attrs = Object.fromEntries([...el.attributes].filter((a) => kept(el, a)).map((a) => [a.name, value(el, a)]));
		const on = el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-pressed') === 'true' || (el.matches('label[data-rac]') && el.hasAttribute('data-selected')) || (el.matches(marker) && el.getAttribute('data-active') === 'true');
		// Children with their attributes in name order: a library that re-sets an attribute moves it to the end.
		const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
		const canon = (n: Node): string => {
			if (n.nodeType === Node.TEXT_NODE) return esc(n.textContent ?? '');
			if (!(n instanceof Element)) return '';
			const tag = n.tagName.toLowerCase();
			const list = [...n.attributes].filter((a) => kept(n, a)).sort((a, b) => (a.name < b.name ? -1 : 1)).map((a) => ` ${a.name}="${value(n, a).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('');
			return /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/.test(tag) ? `<${tag}${list}>` : `<${tag}${list}>${[...n.childNodes].map(canon).join('')}</${tag}>`;
		};
		const mixed = el.getAttribute('aria-checked') === 'mixed' || (el.matches('label[data-rac]') && el.hasAttribute('data-indeterminate'));
		return { attrs, inner: [...el.childNodes].map(canon).join(''), on, mixed };
	}, [id, MARKED] as const);
}

/** How many elements the body holds now. */
async function elementCount(page: Page): Promise<number> {
	return page.evaluate(() => document.body.querySelectorAll('*').length);
}

// Between an element's own attributes and text, and the elements it holds, in a snapshot entry.
const HOLDS = '\u0001';

/**
 * Every element's own attributes and text, and the elements it holds (by index, or markup when added since), aligned
 * to the elements the page had when this was first called: what using a control changed is where two of these differ.
 */
export async function snapshot(page: Page): Promise<string[]> {
	return page.evaluate((holds) => {
		const w = window as unknown as { __mmAll?: Element[]; __mmIndex?: Map<Element, number>; __mmKids?: Map<Element, Element[]> };
		const outside = (el: Element) => !el.closest('template, [data-mm-layer]');
		w.__mmAll ??= [...document.body.querySelectorAll('*')].filter(outside);
		w.__mmIndex ??= new Map(w.__mmAll.map((el, i) => [el, i]));
		w.__mmKids ??= new Map(w.__mmAll.map((el) => [el, [...el.children].filter(outside)]));
		const index = w.__mmIndex;
		// Focus, hover and press follow the pointer and keyboard, not a control's state.
		const transient = /^(tabindex|data-(hovered|pressed|focused|focus-visible|focus-visible-within|focus-within|highlighted))$/;
		return w.__mmAll.map((el) => {
			if (!el.isConnected) return '∅';
			// A child the page put back as it was (a framework rendering it anew) is the one it held.
			const twin = (c: Element) => w.__mmKids!.get(el)?.find((k) => !k.isConnected && k.outerHTML === c.outerHTML);
			const held = [...el.children].filter(outside).map((c) => (index.has(c) ? String(index.get(c)) : twin(c) ? String(index.get(twin(c)!)) : c.outerHTML)).join(',');
			return `${[...el.attributes].filter((a) => !transient.test(a.name)).map((a) => `${a.name}=${a.value}`).sort().join(' ')}|${[...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('')}${holds}${held}`;
		});
	}, HOLDS);
}

/**
 * Lists the page's elements afresh at the next `snapshot`. After a press mounted new elements in place of those listed
 * (a folder closed and opened again), a choice compared with the old list sees what holds the new ones as holding other
 * children in every state their marks differ, and takes it, the choice's own controls inside, as a dependent.
 */
export async function forgetIndex(page: Page): Promise<void> {
	await page.evaluate(() => {
		const w = window as unknown as { __mmAll?: Element[]; __mmIndex?: Map<Element, number>; __mmKids?: Map<Element, Element[]> };
		delete w.__mmAll;
		delete w.__mmIndex;
		delete w.__mmKids;
	});
}

const heldOf = (entry: string) => entry.slice(entry.indexOf(HOLDS) + 1);
const ownOf = (entry: string) => entry.slice(0, entry.indexOf(HOLDS));

/**
 * The elements outside the controls that differ from `base` in some state and are as they were once the group is back
 * in its first state (a clock or a carousel changing on its own is not), by signature at load: the innermost, and
 * each whose children a state added, removed or replaced (a panel a tool shows), with the tags of those it held; and
 * `attrs`, each other whose own attributes changed (a layout a dialog marks hidden), for those alone.
 */
export async function dependentsOf(page: Page, controls: readonly number[], base: readonly string[], states: readonly (readonly string[])[], restored: readonly string[]): Promise<{ index: number; sig: string; nth: number; loaded?: string[]; attrs?: true }[]> {
	const changed = [...base.keys()].filter((i) => base[i] !== '∅' && restored[i] === base[i] && states.some((s) => s[i] !== base[i] && s[i] !== '∅'));
	if (!changed.length) return [];
	const holding = changed.filter((i) => states.some((s) => s[i] !== '∅' && heldOf(s[i]!) !== heldOf(base[i]!)));
	// Only what it holds changed: its children around the controls stay the page's, so it may hold them.
	const around = holding.filter((i) => states.every((s) => s[i] === '∅' || ownOf(s[i]!) === ownOf(base[i]!)));
	const selfChanged = changed.filter((i) => states.some((s) => s[i] !== '∅' && ownOf(s[i]!) !== ownOf(base[i]!)));
	return page.evaluate(
		({ changed, holding, around, selfChanged, controls }) => {
			const w = window as unknown as { __mmAll: Element[]; __mmToggles: Element[]; __mmKids: Map<Element, Element[]> };
			const own = controls.map((id) => w.__mmToggles[id]!);
			const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
			const counts = new Map<string, number>();
			const order = new Map<Element, number>();
			for (const el of document.body.querySelectorAll('*')) {
				if (el.closest('template')) continue;
				const sig = sigOf(el);
				order.set(el, counts.get(sig) ?? 0);
				counts.set(sig, (counts.get(sig) ?? 0) + 1);
			}
			const holders = new Set(holding.map((i) => w.__mmAll[i]!));
			const mayHold = new Set(around.map((i) => w.__mmAll[i]!));
			const self = new Set(selfChanged.map((i) => w.__mmAll[i]!));
			const outside = changed.map((i) => w.__mmAll[i]!).filter((el) => !own.some((c) => c.contains(el)));
			const els = outside.filter((el) => !own.some((c) => el.contains(c) && !mayHold.has(el)));
			const whole = new Set(els.filter((el) => holders.has(el) || !els.some((o) => o !== el && el.contains(o))));
			return outside
				.filter((el) => whole.has(el) || self.has(el))
				.map((el) => ({ index: w.__mmAll.indexOf(el), sig: sigOf(el), nth: order.get(el) ?? 0, ...(!whole.has(el) ? { attrs: true as const } : holders.has(el) ? { loaded: (w.__mmKids.get(el) ?? []).map((c) => c.tagName.toLowerCase()) } : {}) }));
		},
		{ changed, holding, around, selfChanged, controls },
	);
}

/**
 * The dependents' markup once it stopped changing: two reads an animation frame apart (two frames, so a frame's changes
 * have painted) alike, or after 3 s. A script's animation (recharts' bars growing to the chosen data) read at once was
 * caught part way, a bar 55 px high on one visit and 56.9835 on the next (scratch run 48678995032).
 */
async function settledMarkup(page: Page, found: Parameters<typeof dependentMarkup>[1]): Promise<DependentState[]> {
	let last = JSON.stringify(await dependentMarkup(page, found));
	for (const until = Date.now() + 3000; Date.now() < until; ) {
		await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
		const now = JSON.stringify(await dependentMarkup(page, found));
		if (now === last) break;
		last = now;
	}
	return JSON.parse(last) as DependentState[];
}

/** The dependents' markup as the page shows them now, with which children each holder holds (none for one taken by its attributes alone); `atLoad`: as `keepLoaded` kept them. */
export async function dependentMarkup(page: Page, found: readonly { readonly index: number; readonly loaded?: readonly string[]; readonly attrs?: boolean }[], atLoad = false): Promise<DependentState[]> {
	return page.evaluate(({ found, atLoad }) => {
		const w = window as unknown as { __mmAll: Element[]; __mmKids: Map<Element, Element[]>; __mmLoaded?: Map<Element, Element> };
		const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
		const value = (n: Element, a: Attr) => (a.name === 'style' && n instanceof HTMLElement ? n.style.cssText : a.value);
		const canon = (n: Node): string => {
			if (n.nodeType === Node.TEXT_NODE) return esc(n.textContent ?? '');
			if (!(n instanceof Element)) return '';
			const tag = n.tagName.toLowerCase();
			const list = [...n.attributes].sort((a, b) => (a.name < b.name ? -1 : 1)).map((a) => ` ${a.name}="${value(n, a).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('');
			return /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/.test(tag) ? `<${tag}${list}>` : `<${tag}${list}>${[...n.childNodes].map(canon).join('')}</${tag}>`;
		};
		return found.map(({ index, loaded, attrs }) => {
			const el = atLoad ? w.__mmLoaded!.get(w.__mmAll[index]!)! : w.__mmAll[index]!;
			const kids = atLoad ? [...el.children].filter((c) => !c.closest('template, [data-mm-layer]')) : (w.__mmKids.get(el) ?? []);
			const at = (c: Element) => (kids.includes(c) ? kids.indexOf(c) : kids.findIndex((k) => !k.isConnected && k.outerHTML === c.outerHTML));
			const held = loaded ? [...el.children].filter((c) => !c.closest('template, [data-mm-layer]')).map((c) => (at(c) >= 0 ? at(c) : canon(c))) : undefined;
			// Taken by its attributes alone: what it holds is other dependents', so it is the same in every state.
			return { attrs: Object.fromEntries([...el.attributes].map((a) => [a.name, value(el, a)])), inner: attrs ? '' : [...el.childNodes].map(canon).join(''), ...(held ? { held } : {}) };
		});
	}, { found, atLoad });
}

/** Keeps a copy of the body as it is now, each element of it found from the element it copies, for `dependentMarkup(…, true)` and `loadedSigs`. */
export async function keepLoaded(page: Page): Promise<void> {
	await page.evaluate(() => {
		const w = window as unknown as { __mmLoaded?: Map<Element, Element> };
		const copy = document.body.cloneNode(true) as HTMLElement;
		const now = [...document.body.querySelectorAll('*')];
		const kept = [...copy.querySelectorAll('*')];
		w.__mmLoaded = new Map(now.map((el, i) => [el, kept[i]!]));
		(w as unknown as { __mmLoadedBody: Element }).__mmLoadedBody = copy;
	});
}

/** Each snapshot element's signature and occurrence in the body `keepLoaded` kept, as the converted page holds it. */
export async function loadedSigs(page: Page, indexes: readonly number[]): Promise<{ sig: string; nth: number }[]> {
	return page.evaluate((indexes) => {
		const w = window as unknown as { __mmAll: Element[]; __mmLoaded: Map<Element, Element>; __mmLoadedBody: Element };
		const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
		const counts = new Map<string, number>();
		const order = new Map<Element, number>();
		for (const el of w.__mmLoadedBody.querySelectorAll('*')) {
			if (el.closest('template')) continue;
			const sig = sigOf(el);
			order.set(el, counts.get(sig) ?? 0);
			counts.set(sig, (counts.get(sig) ?? 0) + 1);
		}
		return indexes.map((i) => {
			const el = w.__mmLoaded.get(w.__mmAll[i]!)!;
			return { sig: sigOf(el), nth: order.get(el) ?? 0 };
		});
	}, indexes);
}

/** The label a visitor clicks to use a control a click cannot reach: the one around it, else its hidden input's (Base UI's). */
async function labelOf(page: Page, id: number) {
	const handle = await page.evaluateHandle((id) => {
		const el = (window as unknown as { __mmToggles: Element[] }).__mmToggles[id];
		if (!el) return null;
		const input = el.nextElementSibling;
		return el.closest('label') ?? (input instanceof HTMLInputElement ? input.labels?.[0] : undefined) ?? null;
	}, id);
	return handle.asElement() ?? undefined;
}

// Per page, the controls used through their label once a click could not reach them.
const throughLabel = new WeakMap<Page, Set<number>>();

/** `scripted`: the marked buttons of a group the page hides as loaded (a code view behind its preview), pressed by their own click(), as nothing else reaches them, so what each shows is still recorded. */
async function use(page: Page, id: number, scripted?: ReadonlySet<number>): Promise<string | undefined> {
	const handle = await page.evaluateHandle((id) => (window as unknown as { __mmToggles: Element[] }).__mmToggles[id]!, id);
	const el = handle.asElement();
	if (!el) return 'not found';
	if (scripted?.has(id)) {
		await el.evaluate((e) => (e as HTMLElement).click());
		await page.waitForTimeout(150);
		await finishAnimations(page).catch(() => {});
		await atRest(page);
		return undefined;
	}
	let labelled = throughLabel.get(page);
	if (!labelled) throughLabel.set(page, (labelled = new Set()));
	const target = (labelled.has(id) ? await labelOf(page, id) : undefined) ?? el;
	try {
		await target.click({ timeout: 2000 });
	} catch (error) {
		const failed = `could not click: ${(error as Error).message.split('\n')[0]}`;
		const label = target === el ? await labelOf(page, id) : undefined;
		if (!label || !(await label.click({ timeout: 2000 }).then(() => true, () => false))) return failed;
		labelled.add(id);
	}
	// Left where it clicked, the pointer meets whatever the next control's scroll brings under it, and whether that hears of
	// it is chance: /examples/dashboard's chart closed its open tooltip on one recording and not on the other (record-twice, run 51934721866).
	await page.mouse.move(1, 1);
	await page.waitForTimeout(150);
	await finishAnimations(page).catch(() => {});
	// What the use changed is read once it has come to rest: which elements a toggle changed, taken while a chart it gave
	// other data was redrawing, were 10 on one recording of /examples/dashboard and 4 on the other (reuse audit, run 49036467520).
	await atRest(page);
	return undefined;
}

/** The element a click at the control's centre lands on instead of it, as `tag[data-slot]`; none when it lands on the control. */
async function coveredBy(page: Page, id: number): Promise<string | undefined> {
	return page.evaluate((id) => {
		const el = (window as unknown as { __mmToggles: Element[] }).__mmToggles[id]!;
		if (!el.isConnected) return undefined;
		el.scrollIntoView({ block: 'center', inline: 'center' });
		const r = el.getBoundingClientRect();
		const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
		if (!top || el.contains(top)) return undefined;
		const slot = top.getAttribute('data-slot');
		return `${top.tagName.toLowerCase()}${slot ? `[data-slot="${slot}"]` : ''}`;
	}, id);
}

// The tab stop follows focus, which using a control moves: it is not the control's state.
const settled = (attrs: Readonly<Record<string, string>>) => JSON.stringify(Object.entries(attrs).filter(([k]) => k !== 'tabindex').sort());
const same = (a: ToggleState, b: ToggleState) => a.inner === b.inner && settled(a.attrs) === settled(b.attrs);

/**
 * Uses every in-place control of a route at `viewport` (the desktop's by default) and records each state it shows, first
 * waiting until the controls are as `settled` (the route's settled document at that viewport) shows them. Cached by route and viewport.
 */
export async function captureToggles(browser: Browser, origin: string, route: string, dir: string, settled?: string, viewport: Viewport = VIEWPORTS[0]!): Promise<ToggleCapture> {
	const file = join(dir, `${key(viewport === VIEWPORTS[0] ? route : `${viewport.name}:${route}`)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as ToggleCapture, () => undefined);
	// Stored before an unrestored control failed its route, such a control was kept among the skips.
	if (cached && cached.route === route && !cached.skipped.some((s) => s.endsWith(UNRESTORED))) return cached;
	const groups: ToggleGroup[] = [];
	const skipped: string[] = [];
	const unrecorded: string[] = [];
	let atLoad: string[] = [];
	const seen = new Set<string>();
	const scripted = new Set<number>();
	const useSeen = async (page: Page, id: number) => {
		const failed = await use(page, id, scripted);
		for (const w of await documentWords(page).catch(() => [])) seen.add(w);
		return failed;
	};
	const { context, page } = await openPage(browser, captureEnv(origin), viewport);
	// Tapped again, a chosen control that stays chosen may take back what its tap opened beside the choice (a tool's
	// popover, which the page as loaded does not show): true when it did, the page left without it; otherwise the page
	// is left as it was, a group that clears chosen again.
	const closes = async (id: number): Promise<boolean> => {
		const before = await snapshot(page);
		const count = await elementCount(page);
		await useSeen(page, id);
		if (!(await stateOf(page, id)).on) {
			await useSeen(page, id);
			return false;
		}
		const now = await elementCount(page);
		if (now < count) return true;
		if (now > count || (await snapshot(page)).some((entry, i) => entry !== before[i])) await useSeen(page, id);
		return false;
	};
	try {
		await loadPage(page, new URL(route, origin).href);
		await page.waitForTimeout(300);
		if (settled) await awaitSettled(page, settled, SELECTOR);
		atLoad = await documentWords(page);
		const found = await find(page);
		// One choice among buttons: a radio group, or a single-choice toggle group whose pressed buttons unpress each other.
		const chooseOne = async (members: Found[]): Promise<void> => {
			if (members.some((m) => !m.visible) && !members.every((m) => scripted.has(m.id))) {
				skipped.push(`${members[0]!.sig}#${members[0]!.nth}: a radio of its group is not visible`);
				return;
			}
			// The chosen one may have been reached by a tap that opened something beside it (its popover): taken back, as loaded.
			const chosenNow = (await Promise.all(members.map((m) => stateOf(page, m.id)))).findIndex((s) => s.on);
			if (chosenNow >= 0) await closes(members[chosenNow]!.id);
			const initial = await Promise.all(members.map((m) => stateOf(page, m.id)));
			const on = new Map<number, ToggleState>();
			const off = new Map<number, ToggleState>();
			initial.forEach((s, i) => (s.on ? on : off).set(i, s));
			const base = await snapshot(page);
			const snaps: string[][] = [];
			let failed: string | undefined;
			for (let i = 0; i < members.length && !failed; i++) {
				failed = await useSeen(page, members[i]!.id);
				const after = await Promise.all(members.map((m) => stateOf(page, m.id)));
				after.forEach((s, k) => {
					if (s.on && !on.has(k)) on.set(k, s);
					if (!s.on && !off.has(k)) off.set(k, s);
				});
				snaps.push(await snapshot(page));
			}
			// Choosing the chosen one again: a radio group keeps it, a single-choice toggle group clears.
			const last = members.length - 1;
			await useSeen(page, members[last]!.id);
			const clears = !(await stateOf(page, members[last]!.id)).on;
			if (clears) snaps.push(await snapshot(page));
			const chosen = initial.findIndex((s) => s.on);
			if (chosen >= 0) {
				await useSeen(page, members[chosen]!.id);
				await closes(members[chosen]!.id);
			}
			if (failed || members.some((_, k) => !on.has(k) || !off.has(k))) {
				skipped.push(`${members[0]!.sig}#${members[0]!.nth}: ${failed ?? 'a radio never showed both states'}`);
				return;
			}
			const found = await dependentsOf(page, members.map((m) => m.id), base, snaps, await snapshot(page));
			let dependents: Dependent[] | undefined;
			const opens: number[] = [];
			const opened = new Map<number, ToggleState>();
			if (found.length) {
				const states = found.map(() => ({}) as Record<string, DependentState>);
				const record = async (state: string) => (await settledMarkup(page, found)).forEach((m, k) => (states[k]![state] = m));
				for (let i = 0; i < members.length; i++) {
					await useSeen(page, members[i]!.id);
					// Choosing the chosen one of a group that clears clears it: once more chooses it.
					if (!(await stateOf(page, members[i]!.id)).on) await useSeen(page, members[i]!.id);
					await record(String(i));
					if (clears) continue;
					// Its tap may also have opened something the choice does not hold (a tool's popover): tapped again, it goes.
					const tapped = await stateOf(page, members[i]!.id);
					const withOpen = await settledMarkup(page, found);
					if (!(await closes(members[i]!.id))) continue;
					await record(String(i));
					const kept = await stateOf(page, members[i]!.id);
					on.set(i, { attrs: kept.attrs, inner: kept.inner });
					if (!same(tapped, kept)) opened.set(i, { attrs: tapped.attrs, inner: tapped.inner });
					withOpen.forEach((m, k) => {
						if (JSON.stringify(m) !== JSON.stringify(states[k]![String(i)])) states[k]![`open${i}`] = m;
					});
					if (opened.has(i) || states.some((st) => st[`open${i}`])) opens.push(i);
				}
				if (clears) {
					await useSeen(page, members[last]!.id);
					await record('-1');
				}
				if (chosen >= 0) {
					await useSeen(page, members[chosen]!.id);
					if (opens.includes(chosen)) await closes(members[chosen]!.id);
				}
				dependents = found.map((d, k) => ({ sig: d.sig, nth: d.nth, states: states[k]!, ...(d.loaded ? { loaded: d.loaded } : {}) }));
			}
			groups.push({
				kind: 'radio',
				...(clears ? { clears } : {}),
				...(opens.length ? { opens } : {}),
				controls: members.map((m, k) => ({ sig: m.sig, nth: m.nth, role: m.role, initial: initial[k]!.on, on: on.get(k)!, ...(opened.has(k) ? { open: opened.get(k)! } : {}), off: off.get(k)! })),
				...(dependents ? { dependents } : {}),
			});
		};
		const exclusive = new Set<number>();
		const pressedGroups = new Map<number, Found[]>();
		for (const f of found.filter((f) => f.role === 'pressed' && f.group !== undefined && f.visible)) (pressedGroups.get(f.group!) ?? pressedGroups.set(f.group!, []).get(f.group!)!).push(f);
		for (const members of pressedGroups.values()) {
			if (members.length < 2) continue;
			const before = await Promise.all(members.map((m) => stateOf(page, m.id)));
			// Press one that is off, then another (the pressed one, if any): a single value lets only the second stay pressed.
			const ia = before.findIndex((st) => !st.on);
			const ib = before.findIndex((st, k) => k !== ia && st.on) >= 0 ? before.findIndex((st, k) => k !== ia && st.on) : before.findIndex((_, k) => k !== ia);
			if (ia < 0 || ib < 0) continue;
			const a = members[ia]!;
			const b = members[ib]!;
			if (await useSeen(page, a.id)) continue;
			const pressedA = (await stateOf(page, a.id)).on;
			if (await useSeen(page, b.id)) continue;
			const afterB = await Promise.all(members.map((m) => stateOf(page, m.id)));
			if (pressedA && afterB[ib]!.on && !afterB[ia]!.on) {
				const chosen = before.findIndex((st) => st.on);
				if (chosen >= 0) {
					if (!(await stateOf(page, members[chosen]!.id)).on) await useSeen(page, members[chosen]!.id);
				} else await useSeen(page, b.id);
				const restored = await Promise.all(members.map((m) => stateOf(page, m.id)));
				if (restored.some((st, k) => st.on !== before[k]!.on)) {
					unrecorded.push(`${a.sig}#${a.nth}: its single-choice group did not go back to its first state`);
					continue;
				}
				for (const m of members) exclusive.add(m.id);
				await chooseOne(members);
			} else {
				await useSeen(page, b.id);
				await useSeen(page, a.id);
			}
		}
		// By the control chosen at load: the controls whose use unchose it and stayed chosen, which choosing it again undid.
		const selections = new Map<number, Found[]>();
		const controls = found;
		for (const c of found.filter((f) => f.role !== 'radio' && f.role !== 'marked' && !exclusive.has(f.id))) {
			if (!c.visible) {
				skipped.push(`${c.sig}#${c.nth}: not visible`);
				continue;
			}
			const first = await stateOf(page, c.id);
			const peers = controls.filter((f) => f !== c && f.role === c.role && f.visible && !exclusive.has(f.id));
			const peersBefore = await Promise.all(peers.map((p) => stateOf(page, p.id)));
			const base = await snapshot(page);
			const failed = await useSeen(page, c.id);
			if (failed) {
				skipped.push(`${c.sig}#${c.nth}: ${failed}`);
				continue;
			}
			const peersUsed = await Promise.all(peers.map((p) => stateOf(page, p.id)));
			const second = await stateOf(page, c.id);
			const used = await snapshot(page);
			const again = await useSeen(page, c.id);
			const back = await stateOf(page, c.id);
			if (same(first, second)) {
				skipped.push(`${c.sig}#${c.nth}: using it changed nothing in place`);
				continue;
			}
			// Loaded mixed, it switches between its other two states from then on: a third use shows the second's again.
			if (!same(first, back) && first.mixed && !second.mixed && !back.mixed && !same(second, back) && !again && !(await useSeen(page, c.id)) && same(await stateOf(page, c.id), second)) {
				const [on, off] = second.on ? [second, back] : [back, second];
				groups.push({ kind: 'toggle', controls: [{ sig: c.sig, nth: c.nth, role: c.role, initial: false, mixed: { attrs: first.attrs, inner: first.inner }, on: { attrs: on.attrs, inner: on.inner }, off: { attrs: off.attrs, inner: off.inner } }] });
				continue;
			}
			if (!same(first, back)) {
				const unchosen = !again && !first.on && second.on && back.on ? peersBefore.findIndex((s, k) => s.on && !peersUsed[k]!.on) : -1;
				if (unchosen >= 0 && !(await useSeen(page, peers[unchosen]!.id)) && same(await stateOf(page, c.id), first) && (await Promise.all(peers.map((p) => stateOf(page, p.id)))).every((s, k) => s.on === peersBefore[k]!.on)) {
					const chosen = peers[unchosen]!;
					(selections.get(chosen.id) ?? selections.set(chosen.id, [chosen]).get(chosen.id)!).push(c);
					continue;
				}
				// The original itself puts the control out of a click's reach once used: it switches one way there too.
				const cover = again ? await coveredBy(page, c.id) : undefined;
				if (cover) skipped.push(`${c.sig}#${c.nth}: after its first use a click on it lands on ${cover} on the original`);
				else unrecorded.push(`${c.sig}#${c.nth}: ${UNRESTORED}${again ? ` (the second use ${again})` : ''}`);
				continue;
			}
			const [on, off] = first.on ? [first, second] : [second, first];
			const found = await dependentsOf(page, [c.id], base, [used], await snapshot(page));
			let dependents: Dependent[] | undefined;
			if (found.length) {
				const now = await settledMarkup(page, found);
				await useSeen(page, c.id);
				const other = await settledMarkup(page, found);
				await useSeen(page, c.id);
				dependents = found.map((d, k) => ({ sig: d.sig, nth: d.nth, states: { [first.on ? 'on' : 'off']: now[k]!, [first.on ? 'off' : 'on']: other[k]! }, ...(d.loaded ? { loaded: d.loaded } : {}) }));
			}
			groups.push({ kind: 'toggle', controls: [{ sig: c.sig, nth: c.nth, role: c.role, initial: first.on, on: { attrs: on.attrs, inner: on.inner }, off: { attrs: off.attrs, inner: off.inner } }], ...(dependents ? { dependents } : {}) });
		}
		for (const members of selections.values()) {
			const kept = skipped.filter((s) => !members.some((m) => s.startsWith(`${m.sig}#${m.nth}: `)));
			skipped.splice(0, skipped.length, ...kept);
			for (let i = groups.length - 1; i >= 0; i--) if (groups[i]!.controls.some((g) => members.some((m) => m.sig === g.sig && m.nth === g.nth))) groups.splice(i, 1);
			await chooseOne(members.sort((a, b) => a.id - b.id));
		}
		const radios = new Map<number, Found[]>();
		for (const r of found.filter((f) => f.role === 'radio')) (radios.get(r.group!) ?? radios.set(r.group!, []).get(r.group!)!).push(r);
		for (const members of radios.values()) await chooseOne(members);
		// Marked buttons: a member is one a press marks chosen; another (a folder of the tree) is pressed again if it changed.
		const markedGroups = new Map<number, Found[]>();
		for (const m of found.filter((f) => f.role === 'marked')) (markedGroups.get(m.group!) ?? markedGroups.set(m.group!, []).get(m.group!)!).push(m);
		// A press that unmounted and mounted again the buttons it holds (a tree's folder closed and opened again, as Radix
		// Collapsible does) leaves those found before out of the page: every marked button is found again, by what it is and
		// its place, and the groups take the new ones (finding again numbers every control afresh).
		let ids = new Map<number, Found>();
		const again = async (): Promise<void> => {
			const held = [...markedGroups.values()].flat().map((m) => ids.get(m.id) ?? m);
			if (!(await page.evaluate((list) => list.some((id) => !(window as unknown as { __mmToggles: Element[] }).__mmToggles[id]?.isConnected), held.map((m) => m.id)))) return;
			const now = (await find(page)).filter((f) => f.role === 'marked');
			const next = new Map<number, Found>();
			for (const m of [...markedGroups.values()].flat()) {
				const was = ids.get(m.id) ?? m;
				const is = now.find((f) => f.sig === was.sig && f.nth === was.nth);
				if (!is) continue;
				next.set(m.id, is);
				if (scripted.has(was.id)) scripted.add(is.id);
			}
			ids = next;
			await forgetIndex(page);
		};
		const current = (m: Found) => ids.get(m.id) ?? m;
		for (const group of markedGroups.values()) {
			await again();
			const all = group.map(current);
			if (all.every((m) => !m.visible)) for (const m of all) scripted.add(m.id);
			else if (all.some((m) => !m.visible)) {
				skipped.push(`${all[0]!.sig}#${all[0]!.nth}: a marked button of its group is not visible`);
				continue;
			}
			const before = await Promise.all(all.map((m) => stateOf(page, m.id)));
			const k0 = before.findIndex((st) => st.on);
			if (k0 < 0) continue;
			const members = [group[k0]!];
			for (const [k, m] of group.entries()) {
				if (k === k0) continue;
				await again();
				if (await useSeen(page, current(m).id)) continue;
				const now = await stateOf(page, current(m).id);
				if (now.on && !(await stateOf(page, current(group[k0]!).id)).on) {
					members.push(m);
					await useSeen(page, current(group[k0]!).id);
				} else if (!same(now, before[k]!)) {
					await useSeen(page, current(m).id);
					await again();
				}
			}
			await again();
			const chosen = current(group[k0]!);
			if (members.length < 2) {
				skipped.push(`${chosen.sig}#${chosen.nth}: no other marked button of its group takes the mark when pressed`);
				continue;
			}
			await chooseOne(members.map(current).sort((a, b) => a.id - b.id));
		}
	} finally {
		await context.close().catch(() => {});
	}
	const reached = reachedWords(atLoad, seen, settled);
	if (unrecorded.length) return { route, groups, skipped, unrecorded, ...(reached.length ? { reached } : {}) };
	const capture: ToggleCapture = { route, groups, skipped, ...(reached.length ? { reached } : {}) };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

/** Captures every route's in-place controls, `concurrency` at a time. */
export async function captureAllToggles(browser: Browser, origin: string, routes: readonly string[], dir: string, options: { concurrency?: number; log?: (line: string) => void } = {}): Promise<ToggleCapture[]> {
	const out: ToggleCapture[] = new Array(routes.length);
	let next = 0;
	let done = 0;
	const worker = async () => {
		while (next < routes.length) {
			const index = next++;
			out[index] = await captureToggles(browser, origin, routes[index]!, dir).catch((error: Error) => ({ route: routes[index]!, groups: [], skipped: [`the route: ${error.message.split('\n')[0]}`] }));
			done++;
			if (out[index]!.groups.length) options.log?.(`toggles ${done}/${routes.length} ${routes[index]} (${out[index]!.groups.length} groups)`);
		}
	};
	await Promise.all(Array.from({ length: Math.max(1, options.concurrency ?? 4) }, worker));
	return out;
}

/** A site-listed control that only switches attributes in place (a sidebar's trigger), and what one use changed. */
export interface Switch {
	readonly sig: string;
	readonly nth: number;
	/** Each attribute one use changed, on the element with that signature and occurrence: before, and after. */
	readonly changes: readonly { readonly sig: string; readonly nth: number; readonly attr: string; readonly before?: string; readonly after?: string }[];
	/** The cookies the first use wrote, and those the second use (back to the first state) wrote. */
	readonly cookiesOn: readonly CookieWrite[];
	readonly cookiesOff: readonly CookieWrite[];
}

export interface CookieWrite {
	readonly name: string;
	readonly value: string;
	readonly path: string;
	/** Seconds the cookie lives, from its expiry when it was written. */
	readonly maxAge?: number;
	readonly sameSite?: string;
}

export interface SwitchCapture {
	readonly route: string;
	readonly switches: readonly Switch[];
	readonly skipped: readonly string[];
}

/**
 * The seconds a cookie was written to live, from its expiry (seconds since the epoch) read at `readAt`, after the page
 * wrote it: the whole second at or above what is left. Rounded, a cookie read more than half a second after it was written
 * lost a second (604799 for a week, one of two recordings of /view/new-york-v4/dashboard-01, reuse audit run 49036467520).
 * The millisecond allowed under it keeps a cookie read in the second it was written from counting one more.
 */
export function cookieMaxAge(expires: number, readAt: number): number {
	return Math.ceil(expires - readAt - 0.001);
}

async function written(page: Page, before: Map<string, string>): Promise<CookieWrite[]> {
	const now = Date.now() / 1000;
	return (await page.context().cookies())
		.filter((c) => before.get(c.name) !== c.value)
		.map((c) => ({ name: c.name, value: c.value, path: c.path, ...(c.expires > 0 ? { maxAge: cookieMaxAge(c.expires, now) } : {}), ...(c.sameSite && c.sameSite !== 'None' ? { sameSite: c.sameSite } : {}) }));
}

/** Uses each control the site lists as switching attributes in place and records every attribute and cookie one use changes. */
export async function captureSwitches(browser: Browser, origin: string, route: string, dir: string, selectors: readonly string[], settled?: string): Promise<SwitchCapture> {
	const file = join(dir, `${createHash('sha256').update(`switches:v3:${route}|${JSON.stringify(selectors)}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as SwitchCapture, () => undefined);
	if (cached && cached.route === route) return cached;
	const switches: Switch[] = [];
	const skipped: string[] = [];
	const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
	try {
		await loadPage(page, new URL(route, origin).href);
		await page.waitForTimeout(300);
		if (settled) await awaitSettled(page, settled, selectors.join(', '));
		const count = await page.evaluate((selector) => {
			const w = window as unknown as { __mmSwitches: Element[] };
			w.__mmSwitches = [...document.body.querySelectorAll(selector)].filter((el) => {
				const r = el.getBoundingClientRect();
				return r.width > 0 && r.height > 0;
			});
			return w.__mmSwitches.length;
		}, selectors.join(', '));
		for (let id = 0; id < count; id++) {
			const record = async () =>
				page.evaluate(() => {
					const w = window as unknown as { __mmObserved?: MutationRecord[]; __mmObserver?: MutationObserver };
					w.__mmObserved = [];
					w.__mmObserver?.disconnect();
					w.__mmObserver = new MutationObserver((list) => w.__mmObserved!.push(...list));
					w.__mmObserver.observe(document.body, { attributes: true, attributeOldValue: true, subtree: true });
				});
			const collect = async () =>
				page.evaluate(() => {
					const w = window as unknown as { __mmObserved?: MutationRecord[]; __mmObserver?: MutationObserver };
					w.__mmObserver?.disconnect();
					const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
					const counts = new Map<string, number>();
					const order = new Map<Element, number>();
					for (const el of document.body.querySelectorAll('*')) {
						const sig = sigOf(el);
						const n = counts.get(sig) ?? 0;
						counts.set(sig, n + 1);
						order.set(el, n);
					}
					const seen = new Map<string, { sig: string; nth: number; attr: string; before?: string; after?: string }>();
					for (const r of w.__mmObserved ?? []) {
						const el = r.target as Element;
						const attr = r.attributeName!;
						// What a resize redraws (a chart's SVG and its responsive container) is the layout's, not the switch's; a React
						// Aria element's hover, press and focus states are its interactions port's.
						if (!el.isConnected || attr === 'tabindex' || el.closest('svg') || el.closest('[class*="recharts"]')) continue;
						if (el.hasAttribute('data-rac') && /^data-(hovered|pressed|focused|focus-visible|focus-within)$/.test(attr)) continue;
						const key = `${order.get(el)}|${sigOf(el)}|${attr}`;
						const after = el.getAttribute(attr) ?? undefined;
						const was = seen.get(key);
						seen.set(key, { sig: sigOf(el), nth: order.get(el) ?? 0, attr, before: was ? was.before : (r.oldValue ?? undefined), after });
					}
					return [...seen.values()].filter((c) => c.before !== c.after);
				});
			const cookies = new Map((await context.cookies()).map((c) => [c.name, c.value]));
			const control = await page.evaluate((id) => {
				const el = (window as unknown as { __mmSwitches: Element[] }).__mmSwitches[id]!;
				const sigOf = (e: Element) => `${e.tagName.toLowerCase()}|${e.getAttribute('data-slot') ?? ''}|${(e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
				const sig = sigOf(el);
				let nth = 0;
				for (const e of document.body.querySelectorAll('*')) {
					if (e === el) break;
					if (sigOf(e) === sig) nth++;
				}
				return { sig, nth };
			}, id);
			const handle = (await page.evaluateHandle((id) => (window as unknown as { __mmSwitches: Element[] }).__mmSwitches[id]!, id)).asElement();
			if (!handle) continue;
			await record();
			const failed = await handle.click({ timeout: 2000 }).then(() => undefined, (e: Error) => e.message.split('\n')[0]);
			if (failed) {
				skipped.push(`${control.sig}#${control.nth}: ${failed}`);
				continue;
			}
			await page.waitForTimeout(400);
			await finishAnimations(page).catch(() => {});
			const changes = await collect();
			const cookiesOn = await written(page, cookies);
			const between = new Map((await context.cookies()).map((c) => [c.name, c.value]));
			await record();
			await handle.click({ timeout: 2000 }).catch(() => {});
			await page.waitForTimeout(400);
			await finishAnimations(page).catch(() => {});
			const back = await collect();
			const cookiesOff = await written(page, between);
			const restored = changes.every((c) => back.some((b) => b.sig === c.sig && b.nth === c.nth && b.attr === c.attr && b.after === c.before));
			if (!changes.length || !restored) {
				skipped.push(`${control.sig}#${control.nth}: ${changes.length ? UNRESTORED : 'using it changed no attribute'}`);
				continue;
			}
			switches.push({ ...control, changes, cookiesOn, cookiesOff });
		}
	} finally {
		await context.close().catch(() => {});
	}
	const capture: SwitchCapture = { route, switches, skipped };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

/** Captures every route's site-listed switches, `concurrency` at a time. */
export async function captureAllSwitches(browser: Browser, origin: string, routes: readonly string[], dir: string, selectors: readonly string[], options: { concurrency?: number; log?: (line: string) => void } = {}): Promise<SwitchCapture[]> {
	if (!selectors.length) return [];
	const out: SwitchCapture[] = new Array(routes.length);
	let next = 0;
	const worker = async () => {
		while (next < routes.length) {
			const index = next++;
			out[index] = await captureSwitches(browser, origin, routes[index]!, dir, selectors).catch((error: Error) => ({ route: routes[index]!, switches: [], skipped: [`the route: ${error.message.split('\n')[0]}`] }));
			if (out[index]!.switches.length) options.log?.(`switches ${routes[index]} (${out[index]!.switches.length})`);
		}
	};
	await Promise.all(Array.from({ length: Math.max(1, options.concurrency ?? 4) }, worker));
	return out;
}

/** Whether submitting each form of a route left the page on the old site (a JavaScript-handled form does not). */
export interface FormCapture {
	readonly route: string;
	readonly forms: readonly { readonly sig: string; readonly nth: number; readonly navigates: boolean }[];
}

/** Submits every visible form once, from a fresh load each, and records whether the page went somewhere. */
export async function captureForms(browser: Browser, origin: string, route: string, dir: string): Promise<FormCapture> {
	const file = join(dir, `${createHash('sha256').update(`forms:${route}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as FormCapture, () => undefined);
	if (cached && cached.route === route) return cached;
	const forms: { sig: string; nth: number; navigates: boolean }[] = [];
	const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
	try {
		const url = new URL(route, origin).href;
		// The old page's script takes the form over once it runs: submit only after it has.
		const ready = async () => {
			await loadPage(page, url);
			await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
			await page.waitForTimeout(300);
		};
		await ready();
		const found = await page.evaluate(() => {
			const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
			const counts = new Map<string, number>();
			const out: { sig: string; nth: number; index: number }[] = [];
			const all = [...document.body.querySelectorAll('form')];
			for (const el of document.body.querySelectorAll('*')) {
				const sig = sigOf(el);
				const n = counts.get(sig) ?? 0;
				counts.set(sig, n + 1);
				const index = all.indexOf(el as HTMLFormElement);
				const r = el.getBoundingClientRect();
				if (index >= 0 && r.width > 0 && r.height > 0) out.push({ sig, nth: n, index });
			}
			return out;
		});
		for (const f of found.slice(0, 20)) {
			if (page.url() !== url) await ready();
			// A native submission loads a new document: the mark set on this one is gone. A script's own history
			// change (a router updating the query) keeps the document.
			await page.evaluate((i) => {
				(window as unknown as { __mmMark?: boolean }).__mmMark = true;
				const form = document.body.querySelectorAll('form')[i];
				// Constraint validation would stop a native submission before it starts: what is asked is who handles it.
				if (form) form.noValidate = true;
				form?.requestSubmit();
			}, f.index).catch(() => {});
			await page.waitForTimeout(1500);
			await page.waitForLoadState('load').catch(() => {});
			const went = !(await page.evaluate(() => (window as unknown as { __mmMark?: boolean }).__mmMark === true).catch(() => false));
			forms.push({ sig: f.sig, nth: f.nth, navigates: went });
			if (went) await ready();
		}
	} finally {
		await context.close().catch(() => {});
	}
	const capture: FormCapture = { route, forms };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

export async function captureAllForms(browser: Browser, origin: string, routes: readonly string[], dir: string, options: { concurrency?: number } = {}): Promise<FormCapture[]> {
	const out: FormCapture[] = new Array(routes.length);
	let next = 0;
	const worker = async () => {
		while (next < routes.length) {
			const index = next++;
			out[index] = await captureForms(browser, origin, routes[index]!, dir).catch(() => ({ route: routes[index]!, forms: [] }));
		}
	};
	await Promise.all(Array.from({ length: Math.max(1, options.concurrency ?? 4) }, worker));
	return out;
}

/** A site-listed control whose use shows a notification in a live region (a toast), and how long it stayed. */
export interface Notify {
	readonly sig: string;
	readonly nth: number;
	/** The live region it went into, the element before which it went (null at the end), its markup and lifetime. */
	readonly into: { readonly sig: string; readonly nth: number };
	readonly html: string;
	readonly ms: number;
	/** A sonner toast: what its Toast and Toaster were given, and its markup over its life. */
	readonly sonner?: SonnerToast;
	/** A Base UI toast: what its toast and Provider were given, and its root's markup over its life. */
	readonly base?: BaseToastCapture;
	/**
	 * A listing's toast template: the one toast taken, the text its control copied (which the toast names), the site
	 * function that copies and gives the text for any of them, and every control it stands for.
	 */
	readonly template?: { readonly name: string; readonly copied: string; readonly controls: readonly { readonly sig: string; readonly nth: number }[] };
	/** It shows when its form is submitted and passes (the form-library part's mmformsubmit), not on a press. */
	readonly onSubmit?: boolean;
	/** Text the use put in it, by a slot name: what it shows there is what the use gives at the time (the values submitted). */
	readonly texts?: Readonly<Record<string, string>>;
}

/** A sonner toast as the old page's React tree held it (parts/sonner.ts runs it). */
export interface SonnerToast {
	readonly position?: string;
	readonly duration: number | null;
	readonly dismissible: boolean;
	readonly promise: boolean;
	readonly phases: readonly { readonly at: number; readonly type?: string; readonly attrs: readonly (readonly [string, string])[]; readonly inner: string }[];
	readonly toaster: { readonly position: string; readonly gap: number; readonly visibleToasts: number; readonly expand: boolean; readonly hotkey: readonly string[]; readonly ol: readonly (readonly [string, string])[] };
}

/** A Base UI toast as the old page's React tree held it (parts/base-ui/toast.ts runs it). */
export interface BaseToastCapture {
	readonly timeout?: number;
	readonly priority?: 'high' | 'low';
	readonly phases: readonly { readonly at: number; readonly type?: string; readonly attrs: readonly (readonly [string, string])[]; readonly inner: string }[];
	readonly provider: { readonly timeout: number; readonly limit: number };
}

export interface NotifyCapture {
	readonly route: string;
	readonly notifications: readonly Notify[];
}

/** Uses each listed control on a fresh load and records what it added inside a live region, until that went away. */
export async function captureNotifications(browser: Browser, origin: string, route: string, dir: string, selectors: readonly string[], template?: string): Promise<NotifyCapture> {
	const file = join(dir, `${createHash('sha256').update(`notify3:${route}|${JSON.stringify(selectors)}${template ? `|template:${template}` : ''}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as NotifyCapture, () => undefined);
	if (cached && cached.route === route) return cached;
	const notifications: Notify[] = [];
	const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
	const url = new URL(route, origin).href;
	const fresh = async () => {
		await loadPage(page, url);
		await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
		await page.waitForTimeout(300);
	};
	try {
		// A template's text is what its control copied: the clipboard records it.
		if (template)
			await page.addInitScript(() => {
				const writes: string[] = [];
				(window as unknown as { __mmCopied: string[] }).__mmCopied = writes;
				Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t: string) => (writes.push(String(t)), Promise.resolve()), write: () => Promise.resolve(), readText: () => Promise.resolve('') } });
			});
		await fresh();
		const count = await page.evaluate((selector) => [...document.body.querySelectorAll(selector)].filter((el) => el.getBoundingClientRect().width > 0).length, selectors.join(', '));
		for (let i = 0; i < Math.min(count, template ? 1 : 24); i++) {
			if (i > 0) await fresh();
			const found = await page.evaluate(
				({ selector, i }) => {
					const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
					const nthOf = (el: Element) => {
						const sig = sigOf(el);
						let n = 0;
						for (const e of document.body.querySelectorAll('*')) {
							if (e === el) break;
							if (sigOf(e) === sig) n++;
						}
						return n;
					};
					const control = [...document.body.querySelectorAll(selector)].filter((el) => el.getBoundingClientRect().width > 0)[i]!;
					(window as unknown as { __mmControl: Element }).__mmControl = control;
					return { sig: sigOf(control), nth: nthOf(control) };
				},
				{ selector: selectors.join(', '), i },
			);
			const handle = (await page.evaluateHandle(() => (window as unknown as { __mmControl: Element }).__mmControl)).asElement();
			if (!handle) continue;
			const note = await recordNotification(page, () => handle.click({ timeout: 2000 }).then(() => true, () => false), found);
			if (!note) continue;
			const copied = template ? await page.evaluate(() => (window as unknown as { __mmCopied?: string[] }).__mmCopied?.at(-1)) : undefined;
			const controls = template
				? await page.evaluate((selector) => {
						const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
						const listed = new Set(document.body.querySelectorAll(selector));
						const counts = new Map<string, number>();
						const out: { sig: string; nth: number }[] = [];
						for (const el of document.body.querySelectorAll('*')) {
							const sig = sigOf(el);
							const n = counts.get(sig) ?? 0;
							counts.set(sig, n + 1);
							if (listed.has(el)) out.push({ sig, nth: n });
						}
						return out;
					}, selectors.join(', '))
				: [];
			notifications.push({ ...note, ...(template && copied ? { template: { name: template, copied, controls } } : {}) });
		}
	} finally {
		await context.close().catch(() => {});
	}
	const capture: NotifyCapture = { route, notifications };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

/** Watches the page's live regions for what a use adds (run in the page). */
export function watchLiveRegions(): void {
	const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
	const nthOf = (el: Element) => {
		const sig = sigOf(el);
		let n = 0;
		for (const e of document.body.querySelectorAll('*')) {
			if (e === el) break;
			if (sigOf(e) === sig) n++;
		}
		return n;
	};
	type Phase = { at: number; type?: string; attrs: [string, string][]; inner: string };
	const w = window as unknown as { __mmAdded: { node: Element; region: Element }[]; __mmRegions: Map<Element, { sig: string; nth: number }>; __mmWatch?: MutationObserver; __mmUsed?: number; __mmGone?: number; __mmToast?: Element; __mmPhases?: Phase[] };
	w.__mmAdded = [];
	w.__mmRegions = new Map([...document.body.querySelectorAll('[aria-live]')].map((r) => [r, { sig: sigOf(r), nth: nthOf(r) }]));
	// Times on the page's still clock (Date.now, check/freeze.ts), which moves only when a timer fires, to the time it was due:
	// when the control was used, each phase began and the notification went are the page's own timers', on any machine.
	w.__mmUsed = undefined;
	w.__mmGone = undefined;
	w.__mmToast = undefined;
	w.__mmPhases = undefined;
	for (const type of ['pointerdown', 'click', 'keydown', 'input', 'submit']) document.addEventListener(type, () => void (w.__mmUsed ??= Date.now()), { capture: true, once: true });
	w.__mmWatch?.disconnect();
	w.__mmWatch = new MutationObserver((records) => {
		for (const r of records)
			for (const n of r.addedNodes) {
				if (!(n instanceof Element)) continue;
				const region = [...w.__mmRegions.keys()].find((x) => x.contains(n) && x !== n);
				if (region && !w.__mmAdded.some((a) => a.node.contains(n))) w.__mmAdded.push({ node: n, region });
			}
		const used = w.__mmUsed ?? Date.now();
		// A toast whose content changes while it shows (a promise's result): each change, when it came.
		const li = w.__mmToast;
		if (w.__mmPhases && li?.isConnected) {
			const last = w.__mmPhases[w.__mmPhases.length - 1];
			const type = li.getAttribute('data-type') ?? undefined;
			if (!last || last.inner !== li.innerHTML || last.type !== type) w.__mmPhases.push({ at: Date.now() - used, type, attrs: [...li.attributes].map((a) => [a.name, a.value]), inner: li.innerHTML });
		}
		if (w.__mmGone === undefined && w.__mmAdded.length && w.__mmAdded.every((a) => !a.node.isConnected)) w.__mmGone = Date.now() - used;
	});
	w.__mmWatch.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
}

/**
 * What a use (`use`, after the live regions are watched) added inside a live region until it went away: its markup and
 * lifetime, and for a sonner toast its props and each markup it showed over its life. `found` names the control.
 */
export async function recordNotification(page: Page, use: () => Promise<boolean>, found: { sig: string; nth: number }): Promise<Notify | undefined> {
	await page.evaluate(watchLiveRegions);
	if (!(await use())) return undefined;
	// The wait for it to go is in real time; how long it stayed is read off the page's still clock (watchLiveRegions).
	const started = Date.now();
	await page.waitForTimeout(600);
	const added = await page.evaluate(() => {
		const w = window as unknown as { __mmAdded: { node: Element; region: Element }[]; __mmRegions: Map<Element, { sig: string; nth: number }> };
		// The region's own top element the addition went under: the notification's outermost new node.
		return w.__mmAdded.filter((a) => a.node.isConnected).map((a) => {
			let top = a.node;
			while (top.parentElement && top.parentElement !== a.region && !w.__mmAdded.some((b) => b.node === top.parentElement)) top = top.parentElement;
			return { into: w.__mmRegions.get(a.region)!, html: a.node.outerHTML };
		})[0];
	});
	if (!added) return undefined;
	const sonner = await page.evaluate(readSonner).catch(() => undefined);
	const base = sonner ? undefined : await page.evaluate(readBaseToast).catch(() => undefined);
	const phases = sonner ? [...sonner.phases] : base ? [...base.phases] : [];
	// From here the page notes each change of the toast's content (its first, read above, is the phase at 0).
	if (sonner || base) await page.evaluate((first) => void ((window as unknown as { __mmPhases?: unknown[] }).__mmPhases = [first]), phases[0]!).catch(() => {});
	let ms: number | undefined;
	while (Date.now() - started < 15000) {
		const gone = await page.evaluate(() => (window as unknown as { __mmGone?: number }).__mmGone);
		if (gone !== undefined) {
			ms = gone;
			break;
		}
		await page.waitForTimeout(250);
	}
	if (sonner || base) {
		const seen = (await page.evaluate(() => (window as unknown as { __mmPhases?: { at: number; type?: string; attrs: [string, string][]; inner: string }[] }).__mmPhases).catch(() => undefined)) ?? [];
		phases.push(...seen.slice(1));
	}
	return { sig: found.sig, nth: found.nth, into: added.into, html: added.html, ms: ms ?? 15000, ...(sonner ? { sonner: { ...sonner, phases } } : {}), ...(base ? { base: { ...base, phases } } : {}) };
}

/**
 * The Base UI toast the use added, read from its React tree (run in the page): the toast's own timeout and priority, the
 * Provider's timeout and limit, and its root's markup.
 */
function readBaseToast(): (Omit<BaseToastCapture, 'phases'> & { phases: { at: number; type?: string; attrs: [string, string][]; inner: string }[] }) | undefined {
	const w = window as unknown as { __mmAdded: { node: Element }[]; __mmToast?: Element };
	const root = w.__mmAdded.flatMap((a) => (a.node.matches('[data-slot="toast"]') ? [a.node] : [...a.node.querySelectorAll('[data-slot="toast"]')])).find((e) => e.isConnected && e.parentElement?.getAttribute('data-slot') === 'toast-viewport');
	if (!root) return undefined;
	type Fiber = { memoizedProps?: Record<string, unknown>; return?: Fiber };
	const fiberOf = (el: Element) => (el as unknown as Record<string, Fiber>)[Object.keys(el).find((k) => k.startsWith('__reactFiber$'))!];
	let f = fiberOf(root);
	while (f && !(f.memoizedProps && typeof f.memoizedProps.toast === 'object')) f = f.return;
	let provider = f;
	while (provider && !(provider.memoizedProps && 'toastManager' in provider.memoizedProps)) provider = provider.return;
	const toast = f?.memoizedProps?.toast as { timeout?: number; priority?: 'high' | 'low' } | undefined;
	if (!toast) return undefined;
	w.__mmToast = root;
	const props = provider?.memoizedProps ?? {};
	return {
		...(typeof toast.timeout === 'number' ? { timeout: toast.timeout } : {}),
		...(toast.priority ? { priority: toast.priority } : {}),
		phases: [{ at: 0, type: root.getAttribute('data-type') ?? undefined, attrs: [...root.attributes].map((a) => [a.name, a.value]), inner: root.innerHTML }],
		provider: { timeout: typeof props.timeout === 'number' ? props.timeout : 5000, limit: typeof props.limit === 'number' ? props.limit : 3 },
	};
}

/**
 * The toast the use added, read from sonner's React tree (run in the page): the Toast's props (its toast, the Toaster's
 * duration, gap, visible count and expand) and the Toaster's own (position, hotkey), and the list it went into.
 */
function readSonner(): Omit<SonnerToast, 'phases'> & { phases: { at: number; type?: string; attrs: [string, string][]; inner: string }[] } | undefined {
	const w = window as unknown as { __mmAdded: { node: Element }[]; __mmToast?: Element };
	const li = w.__mmAdded.flatMap((a) => (a.node.matches('li[data-sonner-toast]') ? [a.node] : [...a.node.querySelectorAll('li[data-sonner-toast]')])).find((e) => e.isConnected);
	if (!li) return undefined;
	w.__mmToast = li;
	type Fiber = { memoizedProps?: Record<string, unknown>; return?: Fiber };
	const fiberOf = (el: Element) => (el as unknown as Record<string, Fiber>)[Object.keys(el).find((k) => k.startsWith('__reactFiber$'))!];
	let f = fiberOf(li);
	while (f && !(f.memoizedProps && 'visibleToasts' in f.memoizedProps && 'toast' in f.memoizedProps)) f = f.return;
	const section = li.closest('section');
	const toasterProps = section ? fiberOf(section)?.return?.memoizedProps : undefined;
	const props = f?.memoizedProps;
	const ol = li.closest('ol');
	if (!props || !ol) return undefined;
	const toast = props.toast as { position?: string; duration?: number; dismissible?: boolean; promise?: unknown; type?: string };
	const duration = toast.duration || (props.duration as number | undefined) || 4000;
	return {
		...(toast.position ? { position: toast.position } : {}),
		duration: duration === Infinity ? null : duration,
		dismissible: toast.dismissible !== false,
		promise: Boolean(toast.promise),
		phases: [{ at: 0, type: li.getAttribute('data-type') ?? undefined, attrs: [...li.attributes].map((a) => [a.name, a.value]), inner: li.innerHTML }],
		toaster: { position: (toasterProps?.position as string | undefined) ?? 'bottom-right', gap: (props.gap as number | undefined) ?? 14, visibleToasts: (props.visibleToasts as number | undefined) ?? 3, expand: Boolean(props.expandByDefault), hotkey: (toasterProps?.hotkey as string[] | undefined) ?? ['altKey', 'KeyT'], ol: [...ol.attributes].map((a) => [a.name, a.value]) },
	};
}

/** An accordion of the old page, by its root's signature and occurrence, and whether two of its items stayed open together. */
export interface AccordionMode {
	readonly sig: string;
	readonly nth: number;
	readonly multiple: boolean;
}

export interface AccordionCapture {
	readonly route: string;
	readonly accordions: readonly AccordionMode[];
}

/**
 * Opens two items of each accordion one after the other on a fresh load: if the first stays open when the second opens,
 * the accordion lets several items be open at once (Radix `type="multiple"`, Base UI `multiple`).
 */
export async function captureAccordions(browser: Browser, origin: string, route: string, dir: string): Promise<AccordionCapture> {
	const file = join(dir, `${createHash('sha256').update(`accordion:${route}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as AccordionCapture, () => undefined);
	if (cached && cached.route === route) return cached;
	const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
	const accordions: AccordionMode[] = [];
	try {
		await loadPage(page, new URL(route, origin).href);
		await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
		await page.waitForTimeout(300);
		const roots = await page.evaluate(() => {
			const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
			const counts = new Map<string, number>();
			const order = new Map<Element, number>();
			for (const el of document.body.querySelectorAll('*')) {
				const sig = sigOf(el);
				order.set(el, counts.get(sig) ?? 0);
				counts.set(sig, (counts.get(sig) ?? 0) + 1);
			}
			return [...document.querySelectorAll('[data-slot="accordion"]')].map((root, i) => ({ i, sig: sigOf(root), nth: order.get(root) ?? 0 }));
		});
		for (const root of roots) {
			const pick = (n: number) =>
				page.evaluate(
					({ i, n }) => {
						const root = document.querySelectorAll('[data-slot="accordion"]')[i];
						const own = [...(root?.querySelectorAll<HTMLElement>('[data-slot="accordion-trigger"]') ?? [])].filter((t) => t.closest('[data-slot="accordion"]') === root && !t.matches('[disabled], [aria-disabled="true"], [data-disabled]') && t.getBoundingClientRect().width > 0);
						const closed = own.filter((t) => t.getAttribute('aria-expanded') !== 'true');
						const t = closed[n];
						if (!t) return false;
						t.setAttribute('data-mm-probe', String(n));
						return own.length >= 2;
					},
					{ i: root.i, n },
				);
			if (!(await pick(0)) || !(await pick(1))) continue;
			const ok = await page.click('[data-mm-probe="0"]', { timeout: 2000 }).then(() => page.click('[data-mm-probe="1"]', { timeout: 2000 })).then(() => true, () => false);
			if (!ok) continue;
			await page.waitForTimeout(300);
			const multiple = await page.evaluate(() => [...document.querySelectorAll('[data-mm-probe]')].every((t) => t.getAttribute('aria-expanded') === 'true'));
			await page.evaluate(() => {
				for (const t of document.querySelectorAll('[data-mm-probe]')) t.removeAttribute('data-mm-probe');
			});
			accordions.push({ sig: root.sig, nth: root.nth, multiple });
		}
	} finally {
		await context.close().catch(() => {});
	}
	const capture: AccordionCapture = { route, accordions };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

/** A hover card trigger of the old page and the delays it opened and closed after, in ms. */
export interface HoverDelay {
	readonly sig: string;
	readonly nth: number;
	readonly open: number;
	readonly close: number;
}

/**
 * Hovers each hover card trigger on the old page and times, in the page, from the pointer entering to the trigger
 * marked open, and from it leaving to the trigger marked closed: each instance's own delays. Timed on the page's still
 * clock (`Date.now`, check/freeze.ts), which moves only when a timer fires, to the time it was due: the delay is the
 * page's own timer's, exactly, on any machine. Timed in real time and floored to 10 ms, two visits recorded an open
 * delay of 60 and 50 ms and a close delay of 100 and 110 ms (scratch run 48678995032).
 */
export async function captureHoverDelays(browser: Browser, origin: string, route: string, dir: string, others: readonly { readonly sig: string; readonly nth: number }[] = []): Promise<{ readonly route: string; readonly delays: readonly HoverDelay[] }> {
	const file = join(dir, `${createHash('sha256').update(`hover-delay:v4:${route}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as { route: string; delays: HoverDelay[] }, () => undefined);
	if (cached && cached.route === route) return cached;
	const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
	const delays: HoverDelay[] = [];
	try {
		await loadPage(page, new URL(route, origin).href);
		await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
		// The hover card triggers, and those `others` names: a trigger rendered through its child, found by its signature.
		const count = await page.evaluate((others) => {
			const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
			const seen = new Map<string, number>();
			const marked: Element[] = [];
			for (const e of document.body.querySelectorAll('*')) {
				const sig = sigOf(e);
				const nth = seen.get(sig) ?? 0;
				seen.set(sig, nth + 1);
				if ((e.getAttribute('data-slot') === 'hover-card-trigger' || others.some((o) => o.sig === sig && o.nth === nth)) && e.getBoundingClientRect().width > 0) marked.push(e);
			}
			marked.forEach((e, i) => e.setAttribute('data-mm-hover-i', String(i)));
			return marked.length;
		}, others);
		for (let i = 0; i < Math.min(count, 24); i++) {
			await page.mouse.move(1, 1);
			await page.waitForTimeout(800);
			const found = await page.evaluate((i) => {
				const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
				const t = document.querySelector<HTMLElement>(`[data-mm-hover-i="${i}"]`)!;
				let nth = 0;
				for (const e of document.body.querySelectorAll('*')) {
					if (e === t) break;
					if (sigOf(e) === sigOf(t)) nth++;
				}
				// Radix's data-state, Base UI's data-popup-open, React Aria's PreviewTrigger's aria-expanded.
				const opened = () => t.getAttribute('data-state') === 'open' || t.hasAttribute('data-popup-open') || (t.hasAttribute('data-rac') && t.getAttribute('aria-expanded') === 'true');
				const w = window as unknown as { __mmTimes: number[] };
				w.__mmTimes = [];
				// The page's still clock: when the pointer came, the timer the page's own listeners set is due that delay later.
				t.addEventListener('pointerenter', () => w.__mmTimes.length === 0 && w.__mmTimes.push(Date.now()), { once: true });
				t.addEventListener('pointerleave', () => w.__mmTimes.length === 2 && w.__mmTimes.push(Date.now()));
				const observer = new MutationObserver(() => {
					const n = w.__mmTimes.length;
					if (n === 1 && opened()) w.__mmTimes.push(Date.now());
					if (n === 3 && !opened()) {
						w.__mmTimes.push(Date.now());
						observer.disconnect();
					}
				});
				observer.observe(t, { attributes: true });
				t.setAttribute('data-mm-probe', '');
				return { sig: sigOf(t), nth };
			}, i);
			await page.hover('[data-mm-probe]', { timeout: 2000 }).catch(() => {});
			await page.waitForFunction(() => (window as unknown as { __mmTimes: number[] }).__mmTimes.length >= 2, undefined, { timeout: 3000 }).catch(() => {});
			await page.mouse.move(1, 1);
			await page.waitForFunction(() => (window as unknown as { __mmTimes: number[] }).__mmTimes.length >= 4, undefined, { timeout: 3000 }).catch(() => {});
			const times = await page.evaluate(() => {
				document.querySelector('[data-mm-probe]')?.removeAttribute('data-mm-probe');
				return (window as unknown as { __mmTimes: number[] }).__mmTimes;
			});
			if (times.length < 4) continue;
			delays.push({ ...found, open: Math.max(0, times[1]! - times[0]!), close: Math.max(0, times[3]! - times[2]!) });
		}
	} finally {
		await context.close().catch(() => {});
	}
	const capture = { route, delays };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

// Whether a carousel moves over a delay and a half, after a move already under way has settled.
async function movesWithin(page: Page, i: number, delay: number): Promise<boolean> {
	const read = () => page.evaluate((i) => document.querySelectorAll('[data-slot="carousel"]')[i]?.querySelector<HTMLElement>('[data-slot="carousel-content"] > *')?.style.transform ?? '', i);
	await page.waitForTimeout(700);
	const before = await read();
	await page.waitForTimeout(delay * 1.5);
	return (await read()) !== before;
}

/** What the pointer over an autoplaying carousel does to its autoplay: the page's own mouseenter and mouseleave handlers decide. */
async function hoverEffect(page: Page, i: number, delay: number): Promise<CarouselFacts['hover']> {
	const root = page.locator('[data-slot="carousel"]').nth(i);
	await root.scrollIntoViewIfNeeded().catch(() => {});
	const box = await root.boundingBox();
	if (!box) return undefined;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	const moved = await movesWithin(page, i, delay);
	await page.mouse.move(0, 0);
	if (moved) return undefined;
	return (await movesWithin(page, i, delay)) ? 'pause' : 'stop';
}

// An autoplaying carousel was captured wherever Autoplay had taken it: served as Embla shows it at load, on its first snap.
export function restCarousel(root: Tree): void {
	const els = [...walk(root)];
	const track = els.find((e) => attr(e, 'data-slot') === 'carousel-content');
	const first = track && elementChildren(track)[0];
	const style = first && attr(first, 'style');
	if (first && style !== undefined) setAttr(first, 'style', style.replace(/transform:\s*translate3d\([^)]*\)/, 'transform: translate3d(0px, 0px, 0px)'));
	for (const button of els.filter((e) => /^carousel-(previous|next)$/.test(attr(e, 'data-slot') ?? ''))) {
		const off = attr(button, 'data-slot') === 'carousel-previous';
		const rac = attr(button, 'data-rac') !== undefined;
		button.attrs = button.attrs.filter((a) => a.name !== 'disabled' && !(rac && (a.name === 'data-disabled' || a.name === 'tabindex')));
		if (off) button.attrs.push({ name: 'disabled', value: '' }, ...(rac ? [{ name: 'data-disabled', value: 'true' }] : []));
		else if (rac) button.attrs.push({ name: 'tabindex', value: '0' });
	}
}

export interface CarouselFacts {
	readonly sig: string;
	readonly nth: number;
	/** Embla's `align` the snaps were measured with: the one whose first step lands where the old page's did. */
	readonly align: 'start' | 'center' | 'end';
	/** Milliseconds between two moves no one asked for (Embla Autoplay's delay), when the carousel moved by itself. */
	readonly autoplay?: number;
	/** What the pointer over an autoplaying carousel does: `stop` it for good, or `pause` it until the pointer leaves. */
	readonly hover?: 'stop' | 'pause';
}

/**
 * Measures each carousel on the old page: whether it moves by itself (Autoplay) and how often, then presses its Next
 * button once and reads where the track went, to tell which alignment the source gave Embla (its options are passed
 * through as a variable, so the source does not say).
 */
export async function captureCarousels(browser: Browser, origin: string, route: string, dir: string): Promise<{ readonly route: string; readonly carousels: readonly CarouselFacts[] }> {
	const file = join(dir, `${createHash('sha256').update(`carousel:2:${route}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as { route: string; carousels: CarouselFacts[] }, () => undefined);
	if (cached && cached.route === route) return cached;
	const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
	const carousels: CarouselFacts[] = [];
	try {
		await loadPage(page, new URL(route, origin).href);
		await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
		const moves = await page.evaluate(async () => {
			const roots = [...document.querySelectorAll<HTMLElement>('[data-slot="carousel"]')];
			// A move starts when the track changes after resting at least 300 ms (a settling track's last frames are not starts).
			const starts = roots.map(() => [] as number[]);
			const last = roots.map((r) => r.querySelector<HTMLElement>('[data-slot="carousel-content"] > *')?.style.transform ?? '');
			const changed = roots.map(() => performance.now());
			const t0 = performance.now();
			while (performance.now() - t0 < 6000) {
				await new Promise((r) => setTimeout(r, 25));
				const at = performance.now();
				roots.forEach((r, i) => {
					const now = r.querySelector<HTMLElement>('[data-slot="carousel-content"] > *')?.style.transform ?? '';
					if (now === last[i]) return;
					if (at - changed[i]! >= 300) starts[i]!.push(at);
					changed[i] = at;
					last[i] = now;
				});
			}
			return starts;
		});
		const count = moves.length;
		for (let i = 0; i < count; i++) {
			const found = await page.evaluate((i) => {
				const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
				const root = document.querySelectorAll<HTMLElement>('[data-slot="carousel"]')[i]!;
				let nth = 0;
				for (const e of document.body.querySelectorAll('*')) {
					if (e === root) break;
					if (sigOf(e) === sigOf(root)) nth++;
				}
				return { sig: sigOf(root), nth, visible: root.getBoundingClientRect().width > 0 };
			}, i);
			if (!found.visible) continue;
			const starts = moves[i]!;
			const autoplay = starts.length >= 2 ? Math.round((starts[starts.length - 1]! - starts[starts.length - 2]!) / 100) * 100 : undefined;
			const next = page.locator('[data-slot="carousel"]').nth(i).locator('[data-slot="carousel-next"]');
			let align: CarouselFacts['align'] = 'center';
			if (!autoplay && (await next.count()) && (await next.isEnabled().catch(() => false))) {
				await next.scrollIntoViewIfNeeded().catch(() => {});
				await next.click({ timeout: 2000 }).catch(() => {});
				await page.waitForTimeout(1500);
				align = await page.evaluate((i) => {
					const root = document.querySelectorAll<HTMLElement>('[data-slot="carousel"]')[i]!;
					const track = root.querySelector<HTMLElement>('[data-slot="carousel-content"] > *')!;
					const vertical = getComputedStyle(track).flexDirection.startsWith('column');
					const rtl = getComputedStyle(track).direction === 'rtl';
					const m = new DOMMatrixReadOnly(getComputedStyle(track).transform === 'none' ? undefined : getComputedStyle(track).transform);
					const at = vertical ? m.m42 : rtl ? -m.m41 : m.m41;
					const box = track.getBoundingClientRect();
					const size = (r: DOMRect) => (vertical ? r.height : r.width);
					const start = (r: DOMRect) => (vertical ? r.top - box.top : rtl ? box.right - r.right : r.left - box.left);
					const slides = [...track.children].map((s) => s.getBoundingClientRect());
					const view = size(box);
					const content = start(slides[slides.length - 1]!) + size(slides[slides.length - 1]!);
					const second = slides[1];
					if (!second) return 'center' as const;
					const snap = (offset: number) => Math.max(-content + view, Math.min(0, -start(second) + offset));
					const options = { start: snap(0), center: snap((view - size(second)) / 2), end: snap(view - size(second)) };
					return (Object.entries(options).sort((a, b) => Math.abs(a[1] - at) - Math.abs(b[1] - at))[0]![0]) as 'start' | 'center' | 'end';
				}, i);
			}
			const hover = autoplay ? await hoverEffect(page, i, autoplay) : undefined;
			carousels.push({ sig: found.sig, nth: found.nth, align, ...(autoplay ? { autoplay } : {}), ...(hover ? { hover } : {}) });
		}
	} finally {
		await context.close().catch(() => {});
	}
	const capture = { route, carousels };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

export interface ComboboxEmpty {
	readonly sig: string;
	readonly nth: number;
	/** What the combobox's empty element holds on the old page once nothing matches (Base UI renders it only then). */
	readonly html: string;
}

/** Opens each combobox `controls` names on the old page, types what no item contains, and records the empty element's content. */
export async function captureComboboxEmpties(browser: Browser, origin: string, route: string, dir: string, controls: readonly { readonly sig: string; readonly nth: number }[]): Promise<{ readonly route: string; readonly empties: readonly ComboboxEmpty[] }> {
	const file = join(dir, `${createHash('sha256').update(`combobox-empty:${route}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as { route: string; empties: ComboboxEmpty[] }, () => undefined);
	if (cached && cached.route === route) return cached;
	const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
	const empties: ComboboxEmpty[] = [];
	try {
		await loadPage(page, new URL(route, origin).href);
		await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
		for (const control of controls) {
			const marked = await page.evaluate(({ sig, nth }) => {
				const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
				let n = 0;
				for (const e of document.body.querySelectorAll('*')) {
					if (sigOf(e) !== sig) continue;
					if (n++ === nth) {
						e.setAttribute('data-mm-probe', '');
						return true;
					}
				}
				return false;
			}, control);
			if (!marked) continue;
			await page.click('[data-mm-probe]', { timeout: 2000 }).catch(() => {});
			await page.waitForTimeout(300);
			await page.keyboard.type('zqxjzqxj');
			await page.waitForTimeout(400);
			const html = await page.evaluate(() => [...document.querySelectorAll('[data-slot="combobox-empty"]')].find((e) => e.getBoundingClientRect().height > 0 && e.innerHTML.trim())?.innerHTML ?? '');
			for (let i = 0; i < 8; i++) await page.keyboard.press('Backspace');
			await page.keyboard.press('Escape');
			await page.keyboard.press('Escape');
			await page.evaluate(() => document.querySelector('[data-mm-probe]')?.removeAttribute('data-mm-probe'));
			await page.waitForTimeout(200);
			if (html) empties.push({ ...control, html });
		}
	} finally {
		await context.close().catch(() => {});
	}
	const capture = { route, empties };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

/** How the input whose empty state is read is reached from the control: beside it (a ComboBox's button), in the layer it opens (a dialog's Autocomplete), or the control itself. */
export type EmptyReach = 'beside' | 'opens' | 'self';

/**
 * What a React Aria collection filtered by an input renders once nothing matches (its renderEmptyState, which keeps a
 * ComboBox's popover open): the input is reached from the control at sig/nth, typed into, and the listbox's or menu's
 * content read whole.
 */
export async function captureRacEmpties(browser: Browser, origin: string, route: string, dir: string, controls: readonly { readonly sig: string; readonly nth: number; readonly reach: EmptyReach }[]): Promise<{ readonly route: string; readonly empties: readonly ComboboxEmpty[] }> {
	const file = join(dir, `${createHash('sha256').update(`rac-empty:1:${route}|${JSON.stringify(controls)}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as { route: string; empties: ComboboxEmpty[] }, () => undefined);
	if (cached && cached.route === route) return cached;
	const empties: ComboboxEmpty[] = [];
	for (const control of controls) {
		const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
		try {
			await loadPage(page, new URL(route, origin).href);
			await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
			const mark = (reach: EmptyReach) =>
				page.evaluate(({ sig, nth, reach }) => {
					const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
					const visible = (e: Element) => e.getClientRects().length > 0;
					const el = reach === 'opens' ? [...document.querySelectorAll('input[data-rac][aria-autocomplete="list"]')].find((e) => visible(e) && e.closest('[role="dialog"], [data-trigger]')) : [...document.body.querySelectorAll('*')].filter((e) => sigOf(e) === sig)[nth];
					const input = reach === 'beside' ? el?.closest('[data-rac]:has(input[role="combobox"])')?.querySelector('input[role="combobox"]') : el;
					input?.setAttribute('data-mm-probe', '');
					return Boolean(input);
				}, { ...control, reach });
			if (control.reach === 'opens') {
				const opened = await page.evaluate(({ sig, nth }) => {
					const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
					const el = [...document.body.querySelectorAll('*')].filter((e) => sigOf(e) === sig)[nth];
					el?.setAttribute('data-mm-trigger', '');
					return Boolean(el);
				}, control);
				if (!opened) continue;
				await page.click('[data-mm-trigger]', { timeout: 2000 }).catch(() => {});
				await page.waitForTimeout(500);
			}
			if (!(await mark(control.reach))) continue;
			await page.click('[data-mm-probe]', { timeout: 2000 }).catch(() => {});
			await page.keyboard.type('zqxjzqxj');
			await page.waitForTimeout(400);
			const html = await page.evaluate(() => {
				const input = document.querySelector('[data-mm-probe]');
				const named = document.getElementById(input?.getAttribute('aria-controls') ?? '');
				const collection = named?.matches('[data-empty]') ? named : [...document.querySelectorAll('[role="listbox"][data-empty], [role="menu"][data-empty]')].find((e) => e.getClientRects().length);
				return collection ? [...collection.children].map((c) => c.outerHTML).join('') : '';
			});
			if (html) empties.push({ sig: control.sig, nth: control.nth, html });
		} catch {
			// a control whose input cannot be reached keeps no empty state
		} finally {
			await context.close().catch(() => {});
		}
	}
	const capture = { route, empties };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}
