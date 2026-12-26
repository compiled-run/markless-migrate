import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { Browser, BrowserContext, ElementHandle, Page } from 'playwright';
import { openPage } from '../check/browser.ts';
import { captureEnv } from './capture-env.ts';
import { finishAnimations } from '../check/capture.ts';
import { loadPage } from '../check/infrastructure.ts';
import { commandEmptyMark, keepCommandEmpty, markedOf } from './capture.ts';
import { VIEWPORTS, type Viewport } from '../check/types.ts';
import { markTextValues } from './rac-text.ts';
import { atRest, requestsDone, settle, trackSettling } from './settle.ts';
import { instancePropMarks, instanceSpecs, markInstanceProps } from './instance-props.ts';
import { marksOf, missingMarks, type Mark, type Marked } from './marks.ts';
import type { Limit } from './limit.ts';
import { writeRecording } from './recording-file.ts';
import { documentWords, reachedWords as wordsReached } from './reached-words.ts';
import { underPaths } from './viewport-copies.ts';
import { parseFragment } from 'parse5';
import { attr, walk, type ParentNode } from './dom.ts';

// What the old page's React tree knows of the content a gesture added, written on it before it is read.
async function markAdded(page: Page): Promise<void> {
	await page.evaluate(markTextValues);
	await page.evaluate(markInstanceProps, { specs: instanceSpecs(), added: true }).catch(() => {});
}

// A Radix menu a use opened without making the page modal (modal={false}) carries data-mm-modal="false" (reveal).
const modalMark: Mark = { id: 'menu-modal', version: 1, applies: (html) => html.includes('data-radix-menu-content') };

// A cache of content gestures added and markAdded marked: kept while it holds every mark that applies to it.
async function markedCache(file: string, route: string): Promise<Reveal[] | undefined> {
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as { route: string; reveals: Reveal[]; marks?: Marked }, () => undefined);
	if (!cached || cached.route !== route) return undefined;
	return missingMarks(cached.reveals.flatMap((r) => r.added.map((a) => a.html)), cached.marks ?? {}, addedMarks()).length ? undefined : cached.reveals;
}
const saveMarked = (file: string, route: string, reveals: readonly Reveal[]) => writeRecording(file, JSON.stringify({ route, reveals, marks: marksOf(addedMarks()) }));

/** How a control shows what it holds back. */
/** `copy`: a click whose effect kept is what it writes to the clipboard. `download`: the file it saves (name, type, text). */
export type RevealAction = 'click' | 'hover' | 'contextmenu' | 'copy' | 'download';

/** Where a revealed subtree went: under `body`, or under the element at `path` (child element indexes from the body). */
export interface Revealed {
	/** `body`, the path of the element it went under, or `replace`: the control took itself away and this is what its container then held. */
	readonly into: 'body' | 'replace' | 'clipboard' | 'download' | readonly number[];
	/** The element children of the parent before which it went, by index among the parent's children before the reveal; -1 is the end. For `replace`, how many levels above the control the replaced container is. */
	readonly before: number;
	readonly html: string;
	/** `clipboard`: the label (aria-label) the control took once it had copied, where it changed. */
	readonly label?: string;
	/**
	 * `clipboard`: where what it copied was shown, when that is the text of an element the page showed: the `nth` shown
	 * `tag` under the control's ancestor `up` levels above it (the code a file tree chose), read again on each copy.
	 */
	readonly from?: { readonly up: number; readonly tag: string; readonly nth: number };
	/** The key of its own trigger, which another subtree the same use added holds (a tooltip a sheet's opening focus showed). */
	readonly layer?: string;
	/** `body` for content that mounted inside markup a state inserted: the elements it mounted under, from the body's child down, each as its empty tag. */
	readonly ancestors?: readonly string[];
	/** `body` for content that mounted inside the markup a state inserted that also holds its control: where it mounted in that markup. */
	readonly mounted?: InsideAt;
}

export interface Reveal {
	/** The control's id, its aria-controls, or `p:` and its path. */
	readonly key: string;
	readonly path: readonly number[];
	/** The control's tag, data-slot and text, and which element with them it is in document order: found again by these, not the path, in a document from another load. */
	readonly sig?: string;
	readonly nth?: number;
	readonly action: RevealAction;
	readonly viewport: string;
	readonly added: readonly Revealed[];
	/** The reveal whose content holds this one's trigger (a submenu captured from its menu). */
	readonly from?: string;
	/** A tab's use: the attributes it set outside its tab list on elements it did not add. */
	readonly changed?: readonly ChangedAttribute[];
	/** A control inside markup a state inserted (a panel a tool shows): the state, and where in that markup the control is. */
	readonly within?: { readonly owner: StateOwner; readonly at: InsideAt };
}

/** A state that inserts markup: a declared state by name, or the choice a control makes (a tool of a palette, by signature at load). */
export type StateOwner = { readonly state: string } | { readonly control: { readonly sig: string; readonly nth: number }; readonly viewport?: string };

/** An element inside what a state inserted: the element at load it went into, which of its children holds it, and the path below that child. */
export interface InsideAt {
	readonly holder: { readonly sig: string; readonly nth: number };
	readonly child: number;
	readonly path: readonly number[];
	readonly tag: string;
}

/** An attribute a use set: the element's path as `Revealed.into` gives one, and what it then read (null: removed). */
export interface ChangedAttribute {
	readonly path: readonly number[];
	readonly name: string;
	readonly value: string | null;
}

export interface RevealCapture {
	readonly route: string;
	readonly reveals: readonly Reveal[];
	readonly skipped: readonly string[];
	/** Controls found on the first load and not on the page loaded again, as `key (viewport)`: the capture is incomplete, so it is never stored. */
	readonly lost?: readonly string[];
	/** Controls shown at one viewport whose layer was recorded only at another, as `key (shown at a, recorded at b)`: never stored, as with lost. */
	readonly oneViewport?: readonly string[];
	/** The class and id words the document held after a use that it did not hold before it (documentWords), whether or not the use added content, less those the settled document holds (reachedWords). */
	readonly reached?: readonly string[];
	/** The version of each mark written on what the gestures added (addedMarks): a reveal lacking one that applies to it is taken again. */
	readonly marks?: Marked;
	/** Before marks: COMMAND_EMPTY when the commands' empty states were kept. */
	readonly commandEmpty?: number;
	/** Before marks: 1 when each instance's props were written on what it added (instance-props.ts). */
	readonly instanceProps?: number;
}

const textValuesMark: Mark = { id: 'text-values', version: 1, applies: (html) => html.includes('data-rac') && /role="(option|menuitem)/.test(html) };

/** The marks written on what a gesture added before it is read. */
export const addedMarks = (): Mark[] => [commandEmptyMark, textValuesMark, modalMark, ...instancePropMarks()];

// Controls ARIA marks as holding content back, and the gesture that shows it.
export const CONTROLS: readonly (readonly [selector: string, action: RevealAction])[] = [
	['[aria-expanded="false"]:not([aria-disabled="true"]):not([disabled])', 'click'],
	['[role="tab"][aria-selected="false"]:not([aria-disabled="true"]):not([disabled])', 'click'],
	['[data-slot="tooltip-trigger"], [data-slot="hover-card-trigger"]', 'hover'],
	['[data-slot="context-menu-trigger"]', 'contextmenu'],
];

// A hover trigger rendered through its child (Radix asChild, Base UI render) carries the child's data-slot: Radix's keeps
// its data-state, Base UI's its generated id. Hovered in a pass of its own, cached apart from the controls above.
const CHILD_HOVER: readonly (readonly [selector: string, action: RevealAction])[] = [
	[':is(button, a)[data-state="closed"]:not([aria-expanded]):not([aria-pressed]):not([role]), :is(button, a)[id^="base-ui-"]:not([aria-haspopup]):not([aria-expanded]):not([aria-pressed]):not([role])', 'hover'],
];

// Radix ScrollArea (type "hover") mounts its scrollbars when the pointer enters it: hovered in a pass of its own.
const SCROLL_HOVER: readonly (readonly [selector: string, action: RevealAction])[] = [['[data-slot="scroll-area"]:not([data-base-ui-scroll-area-root])', 'hover']];

/** A wide screen, for controls a page shows only from about 1440 px. */
export const WIDE: Viewport = { name: 'wide', width: 1920, height: 1080, isMobile: false };

// reveal:3: older captures could hold another page's content for a control several pages share.
/**
 * The nearest shown element outside the control whose text is `text`, as `Revealed.from` finds it again: the first level
 * up from the control holding one, the innermost such (the code, not the wrappers holding only it), by its tag and which shown one of that tag it is
 * there (run in the page; parts/reveal.ts reads it the same way).
 */
function shownAt(control: Element, text: string): { up: number; tag: string; nth: number } | undefined {
	if (!text.trim()) return undefined;
	// A control behind a view not shown (a code view behind its preview) counts what that view would show with it.
	const hider = (el: Element) => {
		let out: Element | undefined;
		for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) if (getComputedStyle(n).display === 'none') out = n;
		return out;
	};
	const behind = control.getClientRects().length ? undefined : hider(control);
	const shown = (el: Element) => !control.contains(el) && (el.getClientRects().length > 0 || (behind !== undefined && hider(el) === behind));
	let scope = control.parentElement;
	for (let up = 1; scope && scope !== document.documentElement; up++, scope = scope.parentElement) {
		const match = [...scope.querySelectorAll('*')].findLast((el) => shown(el) && el.textContent === text);
		if (!match) continue;
		const tag = match.tagName.toLowerCase();
		return { up, tag, nth: [...scope.getElementsByTagName(tag)].filter(shown).indexOf(match) };
	}
	return undefined;
}

const key = (route: string, extra: readonly (readonly [string, string])[] = []) => createHash('sha256').update(`reveal:4:${route}${extra.length ? `|${JSON.stringify(extra)}` : ''}`).digest('hex').slice(0, 16);

export interface Candidate {
	/** Listed by the site: only a control that takes itself away is recorded. */
	readonly extra?: boolean;
	readonly path: number[];
	readonly sig: string;
	readonly nth: number;
	readonly key: string;
	readonly action: RevealAction;
	readonly visible: boolean;
}

async function candidates(page: Page, extra: readonly (readonly [string, RevealAction])[], controls: readonly (readonly [string, RevealAction])[] = CONTROLS): Promise<Candidate[]> {
	const listed = new Set(extra.map(([selector]) => selector));
	const found = await page.evaluate((controls) => {
		const pathOf = (el: Element): number[] => {
			const out: number[] = [];
			for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) out.unshift([...node.parentElement!.children].indexOf(node));
			return out;
		};
		const seen = new Set<Element>();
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
		const out: { path: number[]; key: string; action: 'click' | 'hover' | 'contextmenu'; visible: boolean; selector: string; sig: string; nth: number }[] = [];
		for (const [selector, action] of controls) {
			for (const el of document.body.querySelectorAll(selector)) {
				if (seen.has(el) || el.closest('template')) continue;
				seen.add(el);
				const rect = el.getBoundingClientRect();
				const style = getComputedStyle(el);
				// What a copy control writes needs no box: one behind a view not shown (a code view behind its preview) is used by a script click.
				const visible = action === 'copy' || (rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.pointerEvents !== 'none');
				const path = pathOf(el);
				// A second control with an id the page already gave another (shadcn's React Aria date pickers) is keyed by the id the converter gives it.
				let key = el.id || el.getAttribute('aria-controls') || `p:${path.join('.')}`;
				if (el.id && document.querySelectorAll(`[id="${CSS.escape(el.id)}"]`)[0] !== el) key = `${el.id}-${[...document.querySelectorAll(`[id="${CSS.escape(el.id)}"]`)].indexOf(el) + 1}`;
				out.push({ path, key, action: action as 'click' | 'hover' | 'contextmenu', visible, selector, sig: sigOf(el), nth: order.get(el) ?? 0 });
			}
		}
		return out;
	}, [...controls, ...extra] as unknown as [string, string][]);
	return found.map(({ selector, ...c }) => ({ ...c, ...(listed.has(selector) ? { extra: true } : {}) }));
}

export async function bodyHash(page: Page): Promise<string> {
	return page.evaluate(() => {
		let h = 0;
		const text = document.body.outerHTML;
		for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
		return String(h);
	});
}

// A cap against a page that never handles the event, not a wait for it: the page's acknowledgement ends it.
const INPUT_MS = 30_000;

/**
 * Clicks a control. It has 2 s to be visible, stable and the target of the pointer; the event is then dispatched apart
 * from that budget, since a busy page acknowledges it only once its main thread has handled it: one 2 s budget for both
 * refused a press the page took longer than that to handle, on a slow machine and not on a fast one.
 */
export async function press(el: ElementHandle<Element>, options: { readonly button?: 'left' | 'right'; readonly position?: { readonly x: number; readonly y: number } } = {}): Promise<void> {
	await el.click({ ...options, trial: true, timeout: 2000 });
	await el.click({ ...options, force: true, timeout: INPUT_MS });
}

/** The control the page holds now in place of one a render replaced: by its id, else by its tag, slot, text and order. */
async function refind(page: Page, candidate: Candidate): Promise<ElementHandle<Element> | undefined> {
	const handle = await page.evaluateHandle(
		([key, sig, nth]): Element | null => {
			const byId = key.startsWith('p:') ? null : document.getElementById(key);
			if (byId && !byId.closest('template')) return byId;
			const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
			let n = 0;
			for (const el of document.body.querySelectorAll('*')) if (!el.closest('template') && sigOf(el) === sig && n++ === nth) return el;
			return null;
		},
		[candidate.key, candidate.sig, candidate.nth] as const,
	);
	return handle.asElement() ?? undefined;
}

/** Where a press reaches the control: its centre, else the first point of its box no other element (a fixed toolbar) lies over. */
async function reachable(el: ElementHandle<Element>): Promise<{ position?: { x: number; y: number } }> {
	const position = await el
		.evaluate((e) => {
			const r = e.getBoundingClientRect();
			const hits = (x: number, y: number) => {
				const top = document.elementFromPoint(r.left + x, r.top + y);
				return top !== null && (top === e || e.contains(top));
			};
			if (hits(r.width / 2, r.height / 2)) return undefined;
			const steps = [0.5, 0.25, 0.75, 0.1, 0.9];
			for (const fy of steps) for (const fx of steps) if (hits(r.width * fx, r.height * fy)) return { x: r.width * fx, y: r.height * fy };
			return undefined;
		})
		.catch(() => undefined);
	return position ? { position } : {};
}

/** Uses one control and records the subtrees its use added to the page. */
export async function reveal(page: Page, candidate: Candidate): Promise<Revealed[] | string> {
	await page.evaluate(() => {
		const w = window as unknown as { __mmAdded?: { parent: Element; node: Element; next: Element | null }[]; __mmObserver?: MutationObserver };
		w.__mmAdded = [];
		(w as unknown as { __mmChanged: Element[] }).__mmChanged = [];
		(w as unknown as { __mmRemoved: unknown[] }).__mmRemoved = [];
		const tab = w as unknown as { __mmTab?: Element; __mmAttrs: { el: Element; name: string; old: string | null }[] };
		tab.__mmTab = undefined;
		tab.__mmAttrs = [];
		w.__mmObserver = new MutationObserver((records) => {
			for (const r of records) {
				if (r.type === 'attributes' && tab.__mmTab && r.target instanceof Element) tab.__mmAttrs.push({ el: r.target, name: r.attributeName!, old: r.oldValue });
				if (r.target instanceof Element && (r.addedNodes.length || r.removedNodes.length)) (w as unknown as { __mmChanged: Element[] }).__mmChanged.push(r.target);
				for (const n of r.addedNodes) if (n instanceof Element && r.target instanceof Element) w.__mmAdded!.push({ parent: r.target, node: n, next: n.nextElementSibling });
				for (const n of r.removedNodes) if (n instanceof Element && r.target instanceof Element) (w as unknown as { __mmRemoved: { parent: Element; html: string }[] }).__mmRemoved.push({ parent: r.target, html: n.outerHTML });
			}
		});
		w.__mmObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeOldValue: true });
		// What the use starts animating in CSS ends as it starts: a script that measures the page as it draws (floating-ui
		// placing a tooltip from its trigger in a sheet still sliding in) measures it where it comes to rest, not at the frame
		// the measure happened to fall on (232 px on one recording of /view/new-york-v4/dashboard-01's phone sidebar and
		// 239 px on the other, reuse audit run 49036467520). The read finished every animation anyway; this ends them first.
		// Ended once the change that starts them is made (a mutation's callback, before the next frame lays the page out and
		// calls its ResizeObservers), and again as any starts later.
		const ends = window as unknown as { __mmEndAnimations?: () => void; __mmEndObserver?: MutationObserver };
		if (ends.__mmEndAnimations) {
			document.removeEventListener('animationstart', ends.__mmEndAnimations, true);
			document.removeEventListener('transitionrun', ends.__mmEndAnimations, true);
		}
		ends.__mmEndObserver?.disconnect();
		ends.__mmEndAnimations = () => {
			for (const a of document.getAnimations()) {
				const end = a.effect?.getComputedTiming().endTime;
				if (a.playState === 'running' && typeof end === 'number' && Number.isFinite(end) && a.timeline === document.timeline) a.finish();
			}
		};
		document.addEventListener('animationstart', ends.__mmEndAnimations, true);
		document.addEventListener('transitionrun', ends.__mmEndAnimations, true);
		ends.__mmEndObserver = new MutationObserver(ends.__mmEndAnimations);
		ends.__mmEndObserver.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
	});
	const target = await page.evaluateHandle((path) => {
		let el: Element = document.body;
		for (const i of path) el = el.children[i]!;
		return el;
	}, candidate.path);
	let el = target.asElement();
	if (!el) return 'not found';
	if (candidate.action === 'download') {
		await page.evaluate(() => {
			const w = window as unknown as { __mmSaved?: { name: string; blob: Blob | undefined }[] };
			w.__mmSaved = [];
			const blobs = new Map<string, Blob>();
			const create = URL.createObjectURL.bind(URL);
			URL.createObjectURL = (o: Blob | MediaSource) => {
				const url = create(o);
				if (o instanceof Blob) blobs.set(url, o);
				return url;
			};
			URL.revokeObjectURL = () => {};
			// The anchor's click saves the file: recorded, and the browser's save is left out.
			HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
				if (this.hasAttribute('download')) w.__mmSaved!.push({ name: this.download, blob: blobs.get(this.href) });
			};
		});
		await el.click({ timeout: 2000 }).catch(() => {});
		await quiet(page, 300);
		const saved = await page.evaluate(async () => {
			const last = (window as unknown as { __mmSaved?: { name: string; blob: Blob | undefined }[] }).__mmSaved?.at(-1);
			return last?.blob ? { name: last.name, type: last.blob.type, text: await last.blob.text() } : undefined;
		});
		return saved ? [{ into: 'download', before: -1, html: JSON.stringify(saved) }] : [];
	}
	if (candidate.action === 'copy') {
		await page.evaluate(() => {
			const w = window as unknown as { __mmClipboard?: string[] };
			w.__mmClipboard = [];
			const write = (text: string) => {
				w.__mmClipboard!.push(text);
				return Promise.resolve();
			};
			Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write, write: () => Promise.resolve(), readText: () => Promise.resolve('') } });
		});
		const before = await el.getAttribute('aria-label').catch(() => null);
		// One behind a view not shown copies on a script click, as its press would once that view shows.
		if (await el.evaluate((e) => e.getClientRects().length > 0).catch(() => false)) await el.click({ timeout: 2000 }).catch(() => {});
		else await el.evaluate((e) => (e as HTMLElement).click()).catch(() => {});
		await quiet(page, 300);
		const written = await page.evaluate(() => (window as unknown as { __mmClipboard?: string[] }).__mmClipboard ?? []);
		const after = await el.getAttribute('aria-label').catch(() => null);
		if (!written.length) return [];
		const text = written[written.length - 1]!;
		const from = await el.evaluate(shownAt, text).catch(() => undefined);
		return [{ into: 'clipboard', before: -1, html: text, ...(after !== null && after !== before ? { label: after } : {}), ...(from ? { from } : {}) }];
	}
	const ready = async (el: ElementHandle<Element>) => {
		await el.evaluate((e) => {
			const chain: Element[] = [];
			for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) chain.push(n);
			(window as unknown as { __mmChain?: Element[] }).__mmChain = chain;
			(window as unknown as { __mmTab?: Element }).__mmTab = e.getAttribute('role') === 'tab' ? e : undefined;
		});
		// Scrolled to and settled first: a popover that closes when the page scrolls (React Aria's ComboBox) would close as the click's own smooth scroll finishes.
		await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
		await settleScroll(page);
		// What changed while scrolling to the control (a late header update) is not the gesture's doing.
		await page.evaluate(() => {
			const w = window as unknown as { __mmAdded: unknown[]; __mmChanged: unknown[]; __mmAttrs: unknown[]; __mmRemoved: unknown[] };
			w.__mmAdded = [];
			w.__mmChanged = [];
			w.__mmRemoved = [];
			w.__mmAttrs = [];
		});
	};
	const act = async (el: ElementHandle<Element>) => {
		if (candidate.action === 'hover') {
			await el.hover({ trial: true, timeout: 2000 });
			await el.hover({ force: true, timeout: INPUT_MS });
			await el.focus().catch(() => {});
			return;
		}
		const button = candidate.action === 'click' ? 'left' : 'right';
		await press(el, { button, ...(await reachable(el)) });
	};
	await ready(el);
	try {
		await act(el);
	} catch (error) {
		// A render replaced the control between finding and pressing it: the one the page now holds in its place is used.
		const again = (await el.evaluate((e) => e.isConnected).catch(() => false)) ? undefined : await refind(page, candidate);
		if (!again) return `could not ${candidate.action}: ${(error as Error).message.split('\n')[0]}`;
		el = again;
		try {
			await ready(el);
			await act(el);
		} catch (error) {
			return `could not ${candidate.action}: ${(error as Error).message.split('\n')[0]}`;
		}
	}
	await quiet(page, candidate.action === 'hover' ? 900 : candidate.extra ? 1500 : 300);
	if (candidate.action === 'click') await keepCommandEmpty(page, '__mmAdded');
	// A control that also opens on hover (Radix NavigationMenu) can be opened by the pointer arriving and closed by the
	// press itself: one still collapsed is pressed again without the pointer.
	if (candidate.action === 'click' && (await el.evaluate((e) => e.isConnected && e.getAttribute('aria-expanded') === 'false').catch(() => false)) && (await page.evaluate(() => (window as unknown as { __mmAdded?: unknown[] }).__mmAdded?.length ?? 0)) === 0) {
		await page.mouse.move(1, 1).catch(() => {});
		await quiet(page, 400);
		await el.evaluate((e) => (e as HTMLElement).click()).catch(() => {});
		await quiet(page, 300);
	}
	// Read once what the use started has come to rest (a chart it gave other data redraws past the settle's cap).
	await atRest(page);
	const replaced = await el.evaluate((e) => !e.isConnected).catch(() => true);
	if (replaced) {
		// A control that takes itself away (a "View Code" button swapping in the full source): what its container holds now.
		const kept = await page.evaluate(() => {
			const w = window as unknown as { __mmObserver?: MutationObserver; __mmChain?: Element[] };
			w.__mmObserver?.disconnect();
			const stop = (window as unknown as { __mmEndAnimations?: () => void }).__mmEndAnimations;
			(window as unknown as { __mmEndObserver?: MutationObserver }).__mmEndObserver?.disconnect();
			if (stop) (document.removeEventListener('animationstart', stop, true), document.removeEventListener('transitionrun', stop, true));
			const chain = w.__mmChain ?? [];
			// The nearest ancestor holding every place the swap changed: the framework may keep the control's own parent and
			// change its siblings too (shadcn's View Code keeps the button's wrapper for the comment and swaps the figure).
			const changed = ((w as unknown as { __mmChanged?: Element[] }).__mmChanged ?? []).filter((n) => n.isConnected);
			const depth = chain.findIndex((n) => n.isConnected && changed.every((c) => n.contains(c)));
			return depth < 0 ? undefined : { depth: depth + 1, html: chain[depth]!.innerHTML };
		});
		return kept ? [{ into: 'replace', before: kept.depth, html: kept.html }] : [];
	}
	await markAdded(page);
	return page.evaluate((key) => {
		const w = window as unknown as { __mmAdded?: { parent: Element; node: Element; next: Element | null }[]; __mmObserver?: MutationObserver };
		w.__mmObserver?.disconnect();
		const stop = (window as unknown as { __mmEndAnimations?: () => void }).__mmEndAnimations;
		(window as unknown as { __mmEndObserver?: MutationObserver }).__mmEndObserver?.disconnect();
		if (stop) (document.removeEventListener('animationstart', stop, true), document.removeEventListener('transitionrun', stop, true));
		const pathOf = (el: Element): number[] => {
			const out: number[] = [];
			for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) out.unshift([...node.parentElement!.children].indexOf(node));
			return out;
		};
		// A node the page took out and put back the same, in the same place, is not what the use revealed: a chart that redraws
		// when a menu locks the page's scroll put its sectors back as they were on some uses of /preview/aria/preview-02 and
		// not on others (record-twice, run 49061262315). The recorders' own marks aside.
		const removed = (w as unknown as { __mmRemoved?: { parent: Element; html: string }[] }).__mmRemoved ?? [];
		const unmarked = (html: string) => {
			const t = document.createElement('template');
			t.innerHTML = html;
			for (const el of t.content.querySelectorAll('*')) for (const at of [...el.attributes]) if (at.name.startsWith('data-mm-')) el.removeAttribute(at.name);
			return t.innerHTML;
		};
		const putBack = (a: { parent: Element; node: Element }) => removed.some((r) => r.parent === a.parent && unmarked(r.html) === unmarked(a.node.outerHTML));
		const added = (w.__mmAdded ?? []).filter((a) => a.node.isConnected && !(w.__mmAdded ?? []).some((b) => b !== a && b.node.contains(a.node)) && !putBack(a));
		// Radix's modal menu turns outside pointer events off, hides the rest of the body and locks its scroll; modal={false} does none.
		const body = document.body;
		const modal = body.style.pointerEvents === 'none' || body.hasAttribute('data-scroll-locked') || [...body.children].some((c) => c.getAttribute('data-aria-hidden') === 'true');
		const MENU = '[data-radix-menu-content][role="menu"]';
		if (!modal) for (const { node } of added) for (const menu of [node, ...node.querySelectorAll(MENU)]) if (menu.matches(MENU)) menu.setAttribute('data-mm-modal', 'false');
		// A tooltip whose trigger another added subtree holds is that trigger's layer: the trigger is marked with its key
		// and read as it was before the tooltip showed.
		const copies = new Map<Element, Element>();
		const layers = new Map<Element, string>();
		for (const a of added) {
			const text = a.parent === document.body ? a.node.querySelector('[role="tooltip"][id]') : null;
			if (!text) continue;
			const described = `[aria-describedby~="${CSS.escape(text.id)}"]`;
			const holder = added.find((b) => b !== a && b.node.querySelector(described))?.node;
			if (!holder) continue;
			const trigger = holder.querySelector(described)!;
			const copy = copies.get(holder) ?? copies.set(holder, holder.cloneNode(true) as Element).get(holder)!;
			let mark = copy;
			for (const i of pathOf(trigger).slice(pathOf(holder).length)) mark = mark.children[i]!;
			const layer = trigger.id || `${key}-tip-${layers.size}`;
			mark.setAttribute('data-mm-key', layer);
			if (mark.hasAttribute('data-state')) mark.setAttribute('data-state', 'closed');
			const rest = mark.getAttribute('aria-describedby')!.split(/\s+/).filter((t) => t && t !== text.id);
			if (rest.length) mark.setAttribute('aria-describedby', rest.join(' '));
			else mark.removeAttribute('aria-describedby');
			layers.set(a.node, layer);
		}
		// What a library's timers set comes in the order they ran, which differs from one visit to the next and means nothing:
		// an empty style attribute, which holds no declaration (Base UI's hover card held it before data-instant on one
		// recording of /docs/components/base/hover-card and after it on the other, run 48926109203), is left out; a style's
		// custom properties come first, by name, and an element's bare flags (data-open="") after its other attributes, by
		// name, then the recorders' own marks (Base UI's select and menu on /docs/components/base/navigation-menu, run
		// 51934721866). Every other attribute and declaration keeps the page's order.
		const ordered = (node: Element): string => {
			const copy = node.cloneNode(true) as Element;
			for (const el of [copy, ...copy.querySelectorAll('*')]) {
				if (el.getAttribute('style') === '') el.removeAttribute('style');
				const style = (el as HTMLElement).style;
				const custom = style ? [...style].filter((name) => name.startsWith('--')).sort() : [];
				if (custom.length) {
					const own = custom.map((name) => `${name}: ${style.getPropertyValue(name)}${style.getPropertyPriority(name) && ' !important'};`);
					for (const name of custom) style.removeProperty(name);
					el.setAttribute('style', [...own, style.cssText].filter(Boolean).join(' '));
				}
				const attrs = [...el.attributes];
				const marks = attrs.filter((a) => a.name.startsWith('data-mm-'));
				const flags = attrs.filter((a) => a.name.startsWith('data-') && a.value === '' && !marks.includes(a)).sort((a, b) => (a.name < b.name ? -1 : 1));
				if (flags.length) for (const a of [...flags, ...marks]) (el.removeAttributeNode(a), el.setAttributeNode(a));
			}
			return copy.outerHTML;
		};
		return added.map((a) => {
			const siblings = [...a.parent.children].filter((c) => !added.some((x) => x.node === c));
			const at = a.next ? siblings.indexOf(a.next) : -1;
			const layer = layers.get(a.node);
			return { into: a.parent === document.body ? ('body' as const) : pathOf(a.parent), before: at, html: ordered(copies.get(a.node) ?? a.node), ...(layer ? { layer } : {}) };
		});
	}, candidate.key);
}

/** The attributes the tab `reveal` last used set outside its tab list, on elements its use did not add. */
async function tabChanges(page: Page): Promise<ChangedAttribute[]> {
	return page.evaluate(() => {
		const w = window as unknown as { __mmTab?: Element; __mmAttrs?: { el: Element; name: string; old: string | null }[]; __mmAdded?: { node: Element }[] };
		const tab = w.__mmTab;
		w.__mmTab = undefined;
		if (!tab) return [];
		const list = tab.closest('[role="tablist"]');
		const added = (w.__mmAdded ?? []).map((a) => a.node).filter((n) => n.isConnected);
		// Paths as on the page before the use: what it added is left out of each parent's children.
		const pathOf = (el: Element): number[] => {
			const out: number[] = [];
			for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) out.unshift([...node.parentElement!.children].filter((c) => !added.includes(c)).indexOf(node));
			return out;
		};
		const first = new Map<Element, Map<string, string | null>>();
		for (const r of w.__mmAttrs ?? []) {
			const names = first.get(r.el) ?? first.set(r.el, new Map()).get(r.el)!;
			if (!names.has(r.name)) names.set(r.name, r.old);
		}
		const out: { path: number[]; name: string; value: string | null }[] = [];
		for (const [el, names] of first) {
			if (!el.isConnected || el === document.body || list?.contains(el) || added.some((a) => a.contains(el))) continue;
			for (const [name, old] of names) if (el.getAttribute(name) !== old) out.push({ path: pathOf(el), name, value: el.getAttribute(name) });
		}
		return out;
	});
}

/** A reveal with each layer of a trigger inside it (Revealed.layer) split out, as a reveal of that trigger's opened from it. */
export function ownLayers(reveal: Reveal): Reveal[] {
	if (!reveal.added.some((a) => a.layer)) return [reveal];
	return [
		{ ...reveal, added: reveal.added.filter((a) => !a.layer) },
		...reveal.added.flatMap(({ layer, ...a }) => (layer ? [{ key: layer, path: [-1], action: 'hover' as const, viewport: reveal.viewport, added: [a], from: reveal.key }] : [])),
	];
}

/** Waits until the page has not scrolled for three frames (a smooth scroll has finished). */
async function settleScroll(page: Page): Promise<void> {
	await page
		.waitForFunction(
			() =>
				new Promise((done) => {
					let last = window.scrollY;
					let still = 0;
					const tick = () => (window.scrollY === last ? ++still : ((last = window.scrollY), (still = 0)), still >= 3 ? done(true) : requestAnimationFrame(tick));
					requestAnimationFrame(tick);
				}),
			undefined,
			{ timeout: 2000 },
		)
		.catch(() => {});
}

/** Waits for what a gesture started: until the page settles (at most `ms`), with the requests it made, then finishes the animations it ran. */
export async function quiet(page: Page, ms: number): Promise<void> {
	await settle(page, ms);
	await finishAnimations(page).catch(() => {});
}

/** The tab selected before another in the same list was chosen, to choose it again afterwards. */
async function selectedSibling(page: Page, path: readonly number[]): Promise<number[] | undefined> {
	return page.evaluate((path) => {
		let el: Element = document.body;
		for (const i of path) el = el.children[i]!;
		if (el.getAttribute('role') !== 'tab') return undefined;
		const list = el.closest('[role="tablist"]');
		const selected = list?.querySelector('[role="tab"][aria-selected="true"]');
		if (!selected) return undefined;
		const out: number[] = [];
		for (let node: Element | null = selected; node && node !== document.body; node = node.parentElement) out.unshift([...node.parentElement!.children].indexOf(node));
		return out;
	}, path);
}

export async function undo(page: Page, previous: number[] | undefined, baseline: string): Promise<boolean> {
	if (previous) {
		await page
			.evaluate((path) => {
				let el: Element = document.body;
				for (const i of path) el = el.children[i]!;
				(el as HTMLElement).click();
			}, previous)
			.catch(() => {});
	} else {
		await page.keyboard.press('Escape').catch(() => {});
		await page.mouse.move(1, 1).catch(() => {});
	}
	await quiet(page, 250);
	if ((await bodyHash(page)) === baseline) return true;
	// Judged once its closing has come to rest: judged mid-close, the page was loaded again on one recording and not on the
	// other, and the client's generated ids that follow restarted on one alone (/docs/components/base/navigation-menu, reuse
	// audit run 49036467520).
	await atRest(page);
	return (await bodyHash(page)) === baseline;
}

/** Whether a settled document holds a dialog open at load (Radix data-state="open", Base UI data-open). */
export const openDialogAtLoad = (html: string): boolean => [...html.matchAll(/<[a-z][^>]*\brole="(?:alert)?dialog"[^>]*>/g)].some(([tag]) => /\s(?:data-open(?:="")?|data-state="open")[\s>]/.test(tag));

async function fresh(browser: Browser, origin: string, route: string, viewport: Viewport, dismiss = false) {
	const { context, page } = await openPage(browser, captureEnv(origin), viewport);
	await trackSettling(context);
	await loadPage(page, new URL(route, origin).href);
	await quiet(page, 300);
	// What the load still fetches (a router's prefetches) ends first, at most 2 s.
	await requestsDone(page, 2000);
	// The page as loaded comes to rest before its first use: a chart drawing its data on load for 1.5 s, still drawing when
	// the first use began, was recorded as part of what that use revealed on one recording of /examples/dashboard and not
	// on the other (record-twice, run 49050149353).
	await atRest(page);
	for (let i = 0; dismiss && i < 3 && (await page.evaluate(() => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some((d) => d.checkVisibility()))); i++) {
		await page.keyboard.press('Escape');
		await quiet(page, 300);
	}
	return { context, page, baseline: await bodyHash(page) };
}

type Open = { context: BrowserContext; page: Page; baseline: string };

/** Uses one candidate the way captureReveals does, then puts the page back; `clean` is false when it could not, and the page must be loaded again. */
async function useCandidate(open: Open, candidate: Candidate, settled?: string): Promise<{ added: Revealed[] | string; changed?: ChangedAttribute[]; reached?: string[]; clean: boolean }> {
	try {
		// Every use scrolls to its control from the top, as on a page just loaded: from where the last use left the page, a
		// popup had 112 px below its trigger and opened upwards, and downwards where the page had been loaded again in
		// between, which is chance (/docs/components/base/navigation-menu, record-twice, run 51934721866).
		await open.page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
		const previous = await selectedSibling(open.page, candidate.path);
		const before = await documentWords(open.page);
		const raw = await reveal(open.page, candidate);
		const added = candidate.extra && typeof raw !== 'string' ? raw.filter((a) => a.into === 'replace' || a.into === 'clipboard' || a.into === 'download') : raw;
		const changed = typeof raw !== 'string' && !candidate.extra ? await tabChanges(open.page) : [];
		const reached = typeof raw !== 'string' ? wordsReached(before, await documentWords(open.page), settled) : [];
		return { added, ...(changed.length ? { changed } : {}), ...(reached.length ? { reached } : {}), clean: await undo(open.page, previous, open.baseline) };
	} catch (error) {
		return { added: `could not use it: ${(error as Error).message.split('\n')[0]}`, clean: false };
	}
}

/** A new load of the route, tried once more when it fails: a pass keeps what it took so far only if it can go on. */
async function reload(open: Open, load: () => Promise<Open>): Promise<Open> {
	await open.context.close().catch(() => {});
	return load().catch(() => load());
}

/** The candidate found on a page loaded since `of` was found there: by its own key, else by what it is and its place among its likes. */
const foundAgain = (found: readonly Candidate[], of: Candidate): Candidate | undefined => (of.key.startsWith('p:') ? undefined : found.find((c) => c.key === of.key && c.action === of.action)) ?? found.find((c) => c.sig === of.sig && c.nth === of.nth && c.action === of.action);

// A page loaded again can be read before its client marks its controls (Base UI's aria-expanded comes with hydration).
export const LATE_MARKS_MS = 5000;
async function waitFound(page: Page, find: (found: readonly Candidate[]) => Candidate | undefined, extra: readonly (readonly [string, RevealAction])[], controls: readonly (readonly [string, RevealAction])[]): Promise<{ found: Candidate[]; candidate: Candidate | undefined }> {
	const until = Date.now() + LATE_MARKS_MS;
	for (;;) {
		const found = await candidates(page, extra, controls);
		const candidate = find(found);
		if (candidate?.visible || Date.now() >= until) return { found, candidate };
		await page.waitForTimeout(200);
	}
}

/** The ids of the controls the settled document (capturePage's, at this viewport) holds. */
async function settledControlIds(page: Page, html: string, selectors: readonly string[]): Promise<string[]> {
	return page.evaluate(
		([html, selector]) => {
			const doc = new DOMParser().parseFromString(html, 'text/html');
			return [...new Set([...doc.body.querySelectorAll(selector)].filter((el) => el.id && !el.closest('template')).map((el) => el.id))];
		},
		[html, selectors.join(', ')] as const,
	);
}

/** Waits, at most LATE_MARKS_MS, until each of `ids` this load holds is marked as a control; returns those still unmarked. */
async function awaitMarks(page: Page, ids: readonly string[], selectors: readonly string[]): Promise<{ id: string; visible: boolean }[]> {
	const until = Date.now() + LATE_MARKS_MS;
	for (;;) {
		const unmarked = await page.evaluate(
			([ids, selector]) =>
				ids.flatMap((id) => {
					const el = document.getElementById(id);
					if (!el || el.closest('template') || el.matches(selector)) return [];
					const rect = el.getBoundingClientRect();
					const style = getComputedStyle(el);
					return [{ id, visible: rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.pointerEvents !== 'none' }];
				}),
			[ids, selectors.join(', ')] as const,
		);
		if (!unmarked.length || Date.now() >= until) return unmarked;
		await page.waitForTimeout(200);
	}
}

/** Uses every control on a route that holds content back, on each viewport where it can be used, and records what each showed. */
export async function captureReveals(browser: Browser, origin: string, route: string, dir: string, viewports: readonly Viewport[] = VIEWPORTS, extra: readonly (readonly [string, RevealAction])[] = [], pass: { readonly controls?: readonly (readonly [string, RevealAction])[]; readonly tag?: string; readonly dismiss?: boolean; readonly settled?: Readonly<Record<string, string>>; readonly phoneOwn?: readonly (readonly number[])[]; readonly only?: readonly string[] } = {}, marks: readonly Mark[] = addedMarks(), taken: ReadonlySet<string> = new Set()): Promise<RevealCapture> {
	const controls = pass.controls ?? CONTROLS;
	const phoneOwn = pass.phoneOwn ?? [];
	const file = join(dir, `${key(`${pass.tag ?? ''}${phoneOwn.length ? `phone-own:${JSON.stringify(phoneOwn)}:` : ''}${route}`, extra)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as RevealCapture, () => undefined);
	// Stored before an incomplete capture was refused, a control lost on a reload was kept among the skips.
	if (cached && cached.route === route && !cached.lost?.length && !cached.oneViewport?.length && !cached.skipped.some((s) => s.endsWith(LOST))) {
		// A capture under the reveal:2 key and later had its text values marked.
		const marked = markedOf(cached, { [textValuesMark.id]: 1 });
		const stale = cached.reveals.filter((r) => missingMarks(r.added.map((a) => a.html), marked, marks).length);
		if (!stale.length) return cached;
		// Only the controls whose content a newer mark reads are used again; every other reveal is kept as it was.
		const taken = await retake(browser, origin, route, stale, extra, controls, viewports, pass.dismiss);
		const capture: RevealCapture = { route, reveals: cached.reveals.map((r) => taken.get(r) ?? r), skipped: cached.skipped, marks: marksOf(marks), ...(cached.reached ? { reached: cached.reached } : {}) };
		await writeRecording(file, JSON.stringify(capture));
		return capture;
	}
	const reveals: Reveal[] = [];
	const skipped: string[] = [];
	const lost: string[] = [];
	const reachedWords = new Set<string>();
	const done = new Set<string>(taken);
	const selectors = [...controls, ...extra].map(([selector]) => selector);
	// Where each control was first seen shown, for the reveals recorded only at a later viewport.
	const shown = new Map<string, string>();
	// Why each control's use failed, at the first viewport it failed at.
	const failed = new Map<string, string>();
	let hidden = true;
	for (const viewport of viewports) {
		// A control another viewport could not show, or markup only the phone holds, is the only reason to load the page again at this one.
		const own = viewport.isMobile && phoneOwn.length > 0;
		if (!hidden && !own) break;
		const all = hidden;
		hidden = false;
		const load = () => fresh(browser, origin, route, viewport, pass.dismiss);
		let open = await load();
		try {
			// The first read waits for the controls the settled page marks (Base UI's aria-expanded comes with hydration).
			const settled = pass.settled?.[viewport.name];
			const unmarked = settled ? await awaitMarks(open.page, await settledControlIds(open.page, settled, selectors), selectors) : [];
			const found = await candidates(open.page, extra, controls);
			for (const c of [...found.filter((c) => c.visible).map((c) => c.key), ...unmarked.filter((u) => u.visible).map((u) => u.id)]) if (!shown.has(c)) shown.set(c, viewport.name);
			hidden = found.some((c) => !c.visible && !done.has(c.key));
			// A page loaded again can lay itself out differently, so each control is found again on it rather than reached by its old path.
			let current = found;
			let waited = false;
			for (const first of found) {
				const ownHere = own && underPaths(phoneOwn, first.path);
				if (!first.visible || !(all || ownHere)) continue;
				// `only`: the controls a pass is for, by signature and order (found again by these on a load at another width).
				if (pass.only && !pass.only.includes(`${first.sig}#${first.nth}`)) continue;
				// A control of the phone's own markup where a desktop control was used (keyed by the same place: the source
				// renders another component there at this width) opens its own layer, under a key of its own.
				const rekey = done.has(first.key) && ownHere && !all && !taken.has(first.key) ? `${first.key}-${viewport.name}` : undefined;
				if (done.has(rekey ?? first.key)) continue;
				let candidate = current === found ? first : foundAgain(current, first);
				if (!candidate?.visible && current !== found && !waited) {
					waited = true;
					({ found: current, candidate } = await waitFound(open.page, (now) => foundAgain(now, first), extra, controls));
				}
				if (!candidate?.visible) {
					lost.push(`${first.key} (${viewport.name})`);
					continue;
				}
				// Found again by its tag, text and place (a load that read it before the client gave it its id), it is still the
				// control found first: its reveal goes under the key it was found by, which the other viewports and passes know.
				candidate = { ...candidate, key: rekey ?? first.key };
				const used = await useCandidate(open, candidate, settled);
				if (!used.clean) {
					open = await reload(open, load);
					current = await candidates(open.page, extra, controls);
					waited = false;
				}
				const added = used.added;
				for (const w of used.reached ?? []) reachedWords.add(w);
				if (typeof added === 'string') {
					skipped.push(`${candidate.key} (${viewport.name}): ${added}`);
					if (!failed.has(candidate.key)) failed.set(candidate.key, `${viewport.name}: ${added}`);
				} else {
					done.add(candidate.key);
					if (added.length || used.changed) reveals.push({ key: candidate.key, path: candidate.path, sig: candidate.sig, nth: candidate.nth, action: candidate.action, viewport: viewport.name, added, ...(used.changed ? { changed: used.changed } : {}) });
				}
			}
		} finally {
			await open.context.close().catch(() => {});
		}
	}
	// The port mounts a layer tagged with a later viewport only there: a control shown earlier would open nothing.
	const oneViewport = reveals.flatMap((r) => {
		const at = shown.get(r.key);
		if (!at || at === r.viewport) return [];
		const why = failed.get(r.key);
		return [`${r.key} (shown at ${at}, recorded at ${r.viewport}${why?.startsWith(`${at}: `) ? `; at ${why}` : ''})`];
	});
	const reached = [...reachedWords].sort();
	if (lost.length || oneViewport.length) return { route, reveals, skipped, ...(lost.length ? { lost } : {}), ...(oneViewport.length ? { oneViewport } : {}) };
	const capture: RevealCapture = { route, reveals, skipped, marks: marksOf(marks), ...(reached.length ? { reached } : {}) };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

const LOST = ': not found on the page loaded again';

/** Why a route's capture fails when it lost controls on a reload or recorded a shown control's layer only at another viewport, naming them; none when it is whole. */
export function incompleteCapture(capture: Pick<RevealCapture, 'lost' | 'oneViewport'>): string | undefined {
	const why = [
		...(capture.lost?.length ? [`${capture.lost.join(', ')} not found on the page loaded again, so their reveals are missing`] : []),
		...(capture.oneViewport?.length ? [`${capture.oneViewport.join(', ')} has a layer only at a viewport other than one that shows it, so it opens nothing there`] : []),
	];
	return why.length ? `capture incomplete: ${why.join('; ')}` : undefined;
}

// The cached reveals' controls used again on a fresh load at each one's viewport, found by key and else by tag, slot, text
// and order: what each shows now, by the reveal it replaces. A control not found again, or showing nothing now, keeps its reveal.
async function retake(browser: Browser, origin: string, route: string, stale: readonly Reveal[], extra: readonly (readonly [string, RevealAction])[], controls: readonly (readonly [string, RevealAction])[], viewports: readonly Viewport[], dismiss = false): Promise<Map<Reveal, Reveal>> {
	const out = new Map<Reveal, Reveal>();
	for (const viewport of viewports.filter((v) => stale.some((r) => r.viewport === v.name))) {
		const load = () => fresh(browser, origin, route, viewport, dismiss);
		let open = await load();
		try {
			let found = await candidates(open.page, extra, controls);
			let reloaded = false;
			for (const old of stale.filter((r) => r.viewport === viewport.name)) {
				const find = (now: readonly Candidate[]) => now.find((c) => c.key === old.key && c.action === old.action) ?? now.find((c) => c.sig === old.sig && c.nth === old.nth && c.action === old.action);
				let candidate = find(found);
				if (!candidate?.visible && reloaded) {
					reloaded = false;
					({ found, candidate } = await waitFound(open.page, find, extra, controls));
				}
				if (!candidate?.visible) continue;
				const used = await useCandidate(open, candidate);
				if (!used.clean) {
					open = await reload(open, load);
					found = await candidates(open.page, extra, controls);
					reloaded = true;
				}
				if (typeof used.added !== 'string' && (used.added.length || used.changed)) out.set(old, { ...old, path: candidate.path, sig: candidate.sig, nth: candidate.nth, added: used.added, ...(used.changed ? { changed: used.changed } : {}) });
			}
		} finally {
			await open.context.close().catch(() => {});
		}
	}
	return out;
}

/** What the site lists beside the controls ARIA marks (lib/site/controls.json): controls that reveal, and those that open a layer ARIA does not mark. */
export interface ListedControls {
	readonly extra?: readonly (readonly [selector: string, action: RevealAction, routes?: string])[];
	readonly opens?: readonly { readonly selector: string; readonly routes?: string }[];
	/** The settled page holds a dialog open at load (openDialogAtLoad): its page's controls are used again with it dismissed. */
	readonly loadDialog?: boolean;
}

/** Every pass over one route's controls (ARIA-marked, listed, child-rendered hovers, listed openers, scroll areas), joined. */
export async function captureRouteReveals(browser: Browser, origin: string, route: string, dir: string, options: ListedControls & { readonly settled?: Readonly<Record<string, string>>; readonly phoneOwn?: readonly (readonly number[])[] } = {}, limit: Limit = (task) => task()): Promise<RevealCapture> {
	const failed = (error: Error): RevealCapture => ({ route, reveals: [], skipped: [`the route: ${error.message.split('\n')[0]}`] });
	// A listed control with routes is the site's on those routes only.
	const extra = (options.extra ?? []).filter(([, , only]) => !only || new RegExp(only).test(route)).map(([selector, action]) => [selector, action] as const);
	const opens = (options.opens ?? []).filter((o) => !o.routes || new RegExp(o.routes).test(route)).map((o) => [o.selector, 'click'] as const);
	// Each pass loads the page afresh, so the passes run at once, each in a slot of `limit`; the wide screen's and the
	// dismissed dialog's passes need the keys the ARIA-marked and listed controls found.
	const pass = (viewports: readonly Viewport[], extraOf: readonly (readonly [string, RevealAction])[], tagged?: { readonly controls: readonly (readonly [string, RevealAction])[]; readonly tag: string; readonly dismiss?: boolean }, marks?: readonly Mark[], taken?: ReadonlySet<string>) => limit(() => captureReveals(browser, origin, route, dir, viewports, extraOf, { ...tagged, settled: options.settled, ...(options.phoneOwn?.length ? { phoneOwn: options.phoneOwn } : {}) }, marks, taken)).catch(failed);
	const [first, child, opened, scroll] = await Promise.all([
		(async () => {
			const [own, listed] = await Promise.all([
				pass(VIEWPORTS, extra),
				// The site's listed controls (View Code) again on their own, cached apart: their swaps are taken from here.
				extra.length ? pass(VIEWPORTS, extra, { controls: [], tag: 'listed-v2:' }) : undefined,
			]);
			const relisted = new Set(listed?.reveals.flatMap((r) => [r.key, `${r.sig}#${r.nth}`]) ?? []);
			const base = listed ? [...own.reveals.filter((r) => !((relisted.has(r.key) || relisted.has(`${r.sig}#${r.nth}`)) && r.added.every((a) => a.into === 'replace' || a.into === 'clipboard' || a.into === 'download'))), ...listed.reveals] : own.reveals;
			const keys = new Set(base.map((r) => r.key));
			const [wide, dismissed, dismissedOpens] = await Promise.all([
				// Controls neither viewport shows (a card a page lays out only from 1440 px) are used once more on a wide screen.
				pass([WIDE], extra, { controls: CONTROLS, tag: 'wide:' }, addedMarks(), keys),
				options.loadDialog ? pass(VIEWPORTS, extra, { controls: CONTROLS, tag: 'dismissed:', dismiss: true }, addedMarks(), keys) : undefined,
				options.loadDialog && opens.length ? pass(VIEWPORTS, [], { controls: opens, tag: 'dismissed-open:', dismiss: true }, addedMarks(), keys) : undefined,
			]);
			return { own, listed, base, keys, wide, dismissed, dismissedOpens };
		})(),
		pass(VIEWPORTS, [], { controls: CHILD_HOVER, tag: 'child-hover:' }),
		// Controls the site lists as opening a layer without ARIA saying so, on the routes it lists them for.
		opens.length ? pass(VIEWPORTS, [], { controls: opens, tag: 'open:' }) : undefined,
		pass(VIEWPORTS, [], { controls: SCROLL_HOVER, tag: 'scroll-area:' }),
	]);
	const { own, listed, base, keys, wide, dismissed, dismissedOpens } = first;
	const more = [...child.reveals, ...(dismissed?.reveals ?? []), ...(dismissedOpens?.reveals.filter((r) => r.added.some((a) => a.into === 'body')) ?? []), ...(opened?.reveals.filter((r) => r.added.some((a) => a.into === 'body')) ?? []), ...scroll.reveals, ...wide.reveals];
	const passes = [own, listed, child, opened, scroll, wide, dismissed, dismissedOpens];
	const lost = passes.flatMap((c) => c?.lost ?? []);
	const oneViewport = passes.flatMap((c) => c?.oneViewport ?? []);
	const reached = [...new Set(passes.flatMap((c) => c?.reached ?? []))].sort();
	return { route: own.route, reveals: [...base, ...more.filter((r) => !keys.has(r.key))].flatMap(ownLayers), ...(lost.length ? { lost } : {}), ...(oneViewport.length ? { oneViewport } : {}), ...(reached.length ? { reached } : {}), skipped: [...own.skipped, ...(listed?.skipped ?? []), ...child.skipped, ...(opened?.skipped ?? []), ...wide.skipped, ...(dismissed?.skipped ?? []), ...(dismissedOpens?.skipped ?? [])] };
}

/**
 * The layers the site's listed switches open at the phone's width, where the source does something else than switch
 * attributes in place (shadcn's sidebar trigger opens the sidebar in a sheet below 768 px): each switch is pressed on a
 * page loaded at the phone's size, and only a press that mounts a layer at the end of the body is kept, as a phone reveal
 * of that control. Cached by route and selectors.
 */
export async function capturePhoneSwitchLayers(browser: Browser, origin: string, route: string, dir: string, selectors: readonly string[], settled?: Readonly<Record<string, string>>, taken: ReadonlySet<string> = new Set()): Promise<RevealCapture> {
	const phone = VIEWPORTS.find((v) => v.isMobile)!;
	const got = await captureReveals(browser, origin, route, dir, [phone], [], { controls: selectors.map((s) => [s, 'click'] as const), tag: 'phone-switch:', ...(settled ? { settled } : {}) }, addedMarks(), taken);
	return { ...got, reveals: got.reveals.filter((r) => r.added.some((a) => a.into === 'body')).flatMap(ownLayers) };
}

const bodyLayers = (r: Reveal) => r.added.filter((a) => a.into === 'body');
// Whether a layer's markup holds a drawer's popup, by its markup's digest: a palette every page mounts is parsed once, not once per page.
const drawerIn = new Map<string, boolean>();
const holdsDrawer = (html: string): boolean => {
	const key = createHash('sha256').update(html).digest('base64');
	let held = drawerIn.get(key);
	if (held === undefined) drawerIn.set(key, (held = [...walk(parseFragment(html) as unknown as ParentNode)].some((el) => attr(el, 'data-swipe-direction') !== undefined)));
	return held;
};
/** Whether a use mounted a Base UI drawer at the end of the body: a layer holding a popup with data-swipe-direction. */
export const mountsBaseDrawer = (r: Reveal): boolean => bodyLayers(r).some((a) => holdsDrawer(a.html));

/**
 * The drawers a control opens at the phone's width when its desktop use mounted a Base UI drawer: a page can give the same
 * trigger another drawer there (useIsMobile choosing its swipe direction and a swipe handle). Only those controls are
 * pressed again, on a page loaded at the phone's size, so a page with no such control loads nothing more; a phone layer
 * whose markup is the desktop one is dropped, and one that differs is kept under the desktop use's key, as its phone
 * variant. Cached by route and the controls' signatures.
 */
export async function capturePhoneDrawerLayers(browser: Browser, origin: string, route: string, dir: string, desktop: readonly Reveal[], settled?: Readonly<Record<string, string>>): Promise<RevealCapture> {
	const phone = VIEWPORTS.find((v) => v.isMobile)!;
	const wanted = new Map(desktop.filter((r) => r.viewport !== phone.name && r.sig !== undefined && r.action === 'click' && !r.from && mountsBaseDrawer(r)).map((r) => [`${r.sig}#${r.nth ?? 0}`, r]));
	if (!wanted.size) return { route, reveals: [], skipped: [] };
	const only = [...wanted.keys()].sort();
	const got = await captureReveals(browser, origin, route, dir, [phone], [], { controls: CONTROLS, tag: `phone-drawer:${JSON.stringify(only)}:`, only, ...(settled ? { settled } : {}) });
	const markup = (r: Reveal) => bodyLayers(r).map((a) => a.html).join('\n');
	const reveals = got.reveals.flatMap((r) => {
		const own = wanted.get(`${r.sig}#${r.nth ?? 0}`);
		if (!own || !bodyLayers(r).length || markup(r) === markup(own)) return [];
		return ownLayers({ ...r, key: own.key, added: bodyLayers(r) });
	});
	return { ...got, reveals };
}

// React Aria's TooltipTrigger renders no element and marks nothing on its child, a PreviewTrigger's press opens nothing,
// and a context-menu MenuTrigger's area is a plain pressable: what each shows is found by resting on each React Aria
// control that opens nothing else, and right-clicking each such area.
const RAC_HOVER = '[data-rac][data-react-aria-pressable]:not([aria-expanded]):not([aria-haspopup]):not(label):not(input), [data-rac][aria-haspopup="dialog"][aria-expanded="false"][style*="touch-callout"], [role="button"][data-react-aria-pressable][id]:not([data-rac])';
const RAC_HOVER_MAX = 60;

/** Hovers each React Aria control that may hold a tooltip or preview and records what it showed. Cached by route. */
export async function captureRacHovers(browser: Browser, origin: string, route: string, dir: string): Promise<readonly Reveal[]> {
	const file = join(dir, `${createHash('sha256').update(`rac-hover:3:${route}|${RAC_HOVER}`).digest('hex').slice(0, 16)}.json`);
	const cached = await markedCache(file, route);
	if (cached) return cached;
	const viewport = VIEWPORTS[0]!;
	let open = await fresh(browser, origin, route, viewport);
	const reveals: Reveal[] = [];
	try {
		const found = await open.page.evaluate(([selector, max]) => {
			const pathOf = (el: Element): number[] => {
				const out: number[] = [];
				for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) out.unshift([...node.parentElement!.children].indexOf(node));
				return out;
			};
			const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
			const counts = new Map<string, number>();
			const order = new Map<Element, number>();
			for (const el of document.body.querySelectorAll('*')) {
				if (el.closest('template')) continue;
				const sig = sigOf(el);
				order.set(el, counts.get(sig) ?? 0);
				counts.set(sig, (counts.get(sig) ?? 0) + 1);
			}
			return [...document.body.querySelectorAll(selector as string)]
				.filter((el) => {
					const r = el.getBoundingClientRect();
					return !el.closest('template') && r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
				})
				.slice(0, max as number)
				.map((el) => ({ path: pathOf(el), key: el.id || `p:${pathOf(el).join('.')}`, sig: sigOf(el), nth: order.get(el) ?? 0, preview: el.getAttribute('aria-haspopup') === 'dialog', area: !el.hasAttribute('data-rac') }));
		}, [RAC_HOVER, RAC_HOVER_MAX] as const);
		// React Aria shows a tooltip on hover only once the pointer has moved on the page (useFocusVisible's modality).
		const moved = () => open.page.mouse.move(2, 2).then(() => open.page.mouse.move(4, 4)).catch(() => {});
		await moved();
		for (const c of found) {
			await open.page.evaluate(() => {
				const w = window as unknown as { __mmAdded?: Element[]; __mmObserver?: MutationObserver };
				w.__mmAdded = [];
				w.__mmObserver = new MutationObserver((records) => {
					for (const r of records) for (const n of r.addedNodes) if (n instanceof Element && r.target === document.body) w.__mmAdded!.push(n);
				});
				w.__mmObserver.observe(document.body, { childList: true });
			});
			const el = (
				await open.page.evaluateHandle((path) => {
					let node: Element = document.body;
					for (const i of path) node = node.children[i]!;
					return node;
				}, c.path)
			).asElement();
			if (!el) continue;
			const used = await (c.area ? el.click({ button: 'right', timeout: 2000 }) : el.hover({ timeout: 2000 })).then(() => true, () => false);
			if (!used) continue;
			// A PreviewTrigger opens after 600 ms.
			await quiet(open.page, c.preview ? 900 : 400);
			await markAdded(open.page);
			const added = await open.page.evaluate(() => {
				const w = window as unknown as { __mmAdded?: Element[]; __mmObserver?: MutationObserver };
				w.__mmObserver?.disconnect();
				const nodes = (w.__mmAdded ?? []).filter((n) => n.isConnected);
				const shows = '[role="tooltip"], [data-trigger="PreviewTrigger"], [data-trigger="MenuTrigger"]';
				if (!nodes.some((n) => n.matches(shows) || n.querySelector(shows))) return [];
				return nodes.map((n) => n.outerHTML);
			});
			if (added.length) reveals.push({ key: c.key, path: c.path, sig: c.sig, nth: c.nth, action: c.area ? 'contextmenu' : 'hover', viewport: viewport.name, added: added.map((html) => ({ into: 'body' as const, before: -1, html })) });
			if (c.area) await open.page.keyboard.press('Escape').catch(() => {});
			await open.page.mouse.move(1, 1).catch(() => {});
			if (added.length) await quiet(open.page, 700);
			if ((await bodyHash(open.page)) !== open.baseline) {
				await open.context.close().catch(() => {});
				open = await fresh(browser, origin, route, viewport);
				await moved();
			}
		}
	} finally {
		await open.context.close().catch(() => {});
	}
	await mkdir(dir, { recursive: true });
	await saveMarked(file, route, reveals);
	return reveals;
}

/**
 * React Aria's submenus: a menu item with aria-haspopup opens its own popover when hovered, which no control in the
 * page shows. Each menu a reveal opened (a press, or a right click on a context menu's area) is opened again, each such
 * item in it hovered, and what it showed recorded as a reveal keyed by the item's id as the menu's reveal has it: the
 * ids React generates on the client follow what mounted before, so an item is found again by its place (one level
 * deep). Cached by route.
 */
export async function captureRacSubmenus(browser: Browser, origin: string, route: string, dir: string, reveals: readonly Reveal[]): Promise<readonly Reveal[]> {
	const menus = reveals.filter((r) => (r.action === 'click' || r.action === 'contextmenu') && r.added.some((a) => /role="menuitem[^"]*"[^>]*aria-haspopup="menu"|aria-haspopup="menu"[^>]*role="menuitem/.test(a.html) && a.html.includes('data-rac')));
	if (!menus.length) return [];
	const file = join(dir, `${createHash('sha256').update(`rac-submenus:4:${route}|${JSON.stringify(menus.map((m) => [m.sig, m.nth, m.path, m.action]))}`).digest('hex').slice(0, 16)}.json`);
	const SUB_ITEM = '[role^="menuitem"][aria-haspopup="menu"]';
	// The submenu items of the open menus, or of the reveal's markup when given.
	const itemsIn = (page: Page, html?: string): Promise<string[]> =>
		page.evaluate(
			([selector, markup]) => (markup === null ? [...document.querySelectorAll(`[data-trigger="MenuTrigger"] ${selector}, [data-trigger] [role="menu"] ${selector}`)] : [...Object.assign(document.createElement('template'), { innerHTML: markup }).content.querySelectorAll(selector)]).map((e) => e.id),
			[SUB_ITEM, html ?? null] as const,
		);
	const cached = await markedCache(file, route);
	if (cached) return cached;
	const out: Reveal[] = [];
	const viewport = VIEWPORTS[0]!;
	for (const menu of menus) {
		const { context, page, baseline } = await fresh(browser, origin, route, viewport);
		void baseline;
		try {
			const open = async () => {
				const el = (
					await page.evaluateHandle((path) => {
						let node: globalThis.Element | undefined = document.body;
						for (const i of path) node = node?.children[i];
						return node ?? null;
					}, menu.path)
				).asElement();
				if (!el) return false;
				await el.click({ timeout: 2000, button: menu.action === 'contextmenu' ? 'right' : 'left' });
				await quiet(page, 400);
				return true;
			};
			if (!(await open())) continue;
			const recorded = await itemsIn(page, menu.added.map((a) => a.html).join(''));
			for (const [k, want] of recorded.entries()) {
				const id = (await itemsIn(page))[k];
				if (!id || !want) continue;
				await page.evaluate(() => {
					const w = window as unknown as { __mmAdded?: globalThis.Element[]; __mmObserver?: MutationObserver };
					w.__mmAdded = [];
					w.__mmObserver = new MutationObserver((records) => {
						for (const r of records) for (const n of r.addedNodes) if (n instanceof globalThis.Element) w.__mmAdded!.push(n);
					});
					w.__mmObserver.observe(document.body, { childList: true, subtree: true });
				});
				const item = page.locator(`[id="${id}"]`);
				const hovered = await item.hover({ timeout: 2000 }).then(() => true, () => false);
				if (!hovered) continue;
				await quiet(page, 500);
				await markAdded(page);
				const added = await page.evaluate(() => {
					const w = window as unknown as { __mmAdded?: globalThis.Element[]; __mmObserver?: MutationObserver };
					w.__mmObserver?.disconnect();
					const nodes = (w.__mmAdded ?? []).filter((n) => n.isConnected && n.querySelector('[data-trigger="SubmenuTrigger"], [role="menu"]'));
					// The submenu's popover, outermost first, without what is inside another added node.
					return nodes.filter((n) => !nodes.some((m) => m !== n && m.contains(n))).map((n) => n.outerHTML);
				});
				if (added.length) out.push({ key: want, from: menu.key, path: [-1], action: 'hover', viewport: viewport.name, added: added.map((html) => ({ into: 'body' as const, before: -1, html: html.split(id).join(want) })) });
				// Back to the menu alone: away from the item, so the submenu closes, then the menu is the only layer.
				await page.keyboard.press('Escape').catch(() => {});
				await quiet(page, 300);
				if (!(await page.locator('[data-trigger="MenuTrigger"]').count())) await open();
			}
		} catch {
			// a menu that cannot be opened again keeps its submenus static
		} finally {
			await context.close().catch(() => {});
		}
	}
	await mkdir(dir, { recursive: true });
	await saveMarked(file, route, out);
	return out;
}

/** How many submenus deep a Radix menu's are captured (the Submenus story's WorkOS menu is two). */
const SUBMENU_DEPTH = 3;

/**
 * Radix submenus (DropdownMenu.Sub, ContextMenu.Sub, Menubar.Sub): a sub-trigger mounts its content only when the
 * pointer rests on it, inside a menu no control in the page shows. Each menu a reveal opened is opened again, each
 * sub-trigger in it hovered, and the content it mounted (portaled to the body, or, unportaled, inside the parent
 * menu: its popper wrapper is fixed either way) recorded as a body layer, and so on into the submenus it holds.
 * Radix ids its items as each menu mounts, so menus captured on fresh pages share them: a submenu is keyed by its menu's key and its place, and
 * its trigger in the menu's reveal is marked with that key (data-mm-key). Returns those menus' reveals, so marked,
 * and the submenus. Cached by route.
 */
export async function captureRadixSubmenus(browser: Browser, origin: string, route: string, dir: string, reveals: readonly Reveal[]): Promise<readonly Reveal[]> {
	const menus = reveals.filter((r) => (r.action === 'click' || r.action === 'contextmenu') && r.added.some((a) => a.html.includes('data-radix-menu-content') && /aria-haspopup="menu"/.test(a.html)));
	if (!menus.length) return [];
	const file = join(dir, `${createHash('sha256').update(`radix-submenus:5:${route}|${JSON.stringify(menus.map((m) => [m.sig, m.nth, m.path, m.action]))}`).digest('hex').slice(0, 16)}.json`);
	const cached = await markedCache(file, route);
	if (cached) return cached;
	const out: Reveal[] = [];
	const marked: Reveal[] = [];
	const viewport = VIEWPORTS[0]!;
	const SUB_TRIGGER = '[data-radix-menu-content] [role^="menuitem"][aria-haspopup="menu"]';
	type Trigger = { readonly id: string; readonly controls: string; readonly disabled: boolean };
	// The sub-triggers of the reveal's markup when given, else in the page those of the open submenu whose content has
	// the id `scope`, else of the open menu.
	const triggersIn = (page: Page, html?: string, scope?: string): Promise<Trigger[]> =>
		page.evaluate(
			([selector, markup, within]) => {
				const root = markup !== null ? Object.assign(document.createElement('template'), { innerHTML: markup }).content : within !== null ? document.getElementById(within) : document;
				return [...(root?.querySelectorAll(within !== null && markup === null ? '[role^="menuitem"][aria-haspopup="menu"]' : selector) ?? [])].map((e) => ({ id: e.id, controls: e.getAttribute('aria-controls') ?? '', disabled: e.hasAttribute('data-disabled') }));
			},
			[SUB_TRIGGER, html ?? null, scope ?? null] as const,
		);
	// The recorded markup with each of these sub-triggers marked with the key of the submenu it opens.
	const marking = (page: Page, html: readonly string[], keys: readonly (readonly [id: string, key: string])[]): Promise<string[]> =>
		page.evaluate(
			([html, keys]) =>
				html.map((markup) => {
					const t = Object.assign(document.createElement('template'), { innerHTML: markup });
					for (const [id, key] of keys) t.content.querySelector(`[id="${CSS.escape(id)}"]`)?.setAttribute('data-mm-key', key);
					return t.innerHTML;
				}),
			[html, keys] as const,
		);
	for (const menu of menus) {
		const { context, page } = await fresh(browser, origin, route, viewport);
		try {
			const opened = () => page.locator('[data-radix-menu-content]').count().then((n) => n > 0);
			const open = async () => {
				const el = (
					await page.evaluateHandle((path) => {
						let node: globalThis.Element | undefined = document.body;
						for (const i of path) node = node?.children[i];
						return node ?? null;
					}, menu.path)
				).asElement();
				if (!el) return false;
				await el.click({ timeout: 2000, button: menu.action === 'contextmenu' ? 'right' : 'left' });
				await quiet(page, 400);
				return opened();
			};
			const hover = async (id: string) => {
				const hovered = await page.locator(`[id="${id}"]`).hover({ timeout: 2000 }).then(() => true, () => false);
				// Radix opens a submenu 100 ms after the pointer moves onto its trigger.
				if (hovered) await quiet(page, 500);
				return hovered;
			};
			// The menu open again and, along `chain`, each submenu by its trigger's place: the last one's sub-triggers.
			const reach = async (chain: readonly number[]): Promise<{ triggers: Trigger[]; scope?: string } | undefined> => {
				if (!(await opened()) && !(await open())) return undefined;
				let scope: string | undefined;
				for (const k of chain) {
					const mine = (await triggersIn(page, undefined, scope))[k];
					if (!mine?.id || !mine.controls || !(await hover(mine.id))) return undefined;
					scope = mine.controls;
				}
				return { triggers: await triggersIn(page, undefined, scope), ...(scope ? { scope } : {}) };
			};
			// What the sub-trigger at place `k` of the menu `chain` reaches opens, under the recorded ids (`want`), then its own submenus.
			const capture = async (chain: readonly number[], k: number, want: Trigger, key: string, sink: Reveal[]): Promise<boolean> => {
				const mine = (await reach(chain))?.triggers[k];
				if (!mine?.id) return false;
				await page.evaluate(() => {
					const w = window as unknown as { __mmAdded?: globalThis.Element[]; __mmObserver?: MutationObserver };
					w.__mmAdded = [];
					w.__mmObserver = new MutationObserver((records) => {
						for (const r of records) for (const n of r.addedNodes) if (n instanceof globalThis.Element) w.__mmAdded!.push(n);
					});
					w.__mmObserver.observe(document.body, { childList: true, subtree: true });
				});
				await hover(mine.id);
				await markAdded(page);
				const added = await page.evaluate(() => {
					const w = window as unknown as { __mmAdded?: globalThis.Element[]; __mmObserver?: MutationObserver };
					w.__mmObserver?.disconnect();
					const nodes = (w.__mmAdded ?? []).filter((n) => n.isConnected && (n.matches('[data-radix-menu-content]') || n.querySelector('[data-radix-menu-content]')));
					return nodes.filter((n) => !nodes.some((m) => m !== n && m.contains(n))).map((n) => n.outerHTML);
				});
				// Escape closes the whole menu (a submenu's Escape closes its root): it is opened again for the next one.
				await page.keyboard.press('Escape').catch(() => {});
				await quiet(page, 300);
				if (!added.length) return false;
				const named = (html: string) => [[mine.id, want.id], [mine.controls, want.controls]].reduce((h, [from, to]) => (from && to ? h.split(from).join(to) : h), html);
				let html = added.map(named);
				const nested: Reveal[] = [];
				const keys: [id: string, key: string][] = [];
				if (chain.length + 1 < SUBMENU_DEPTH) {
					for (const [j, inner] of (await triggersIn(page, html.join(''))).entries()) {
						if (inner.disabled || !inner.id) continue;
						if (await capture([...chain, k], j, inner, `${key}-sub-${j}`, nested)) keys.push([inner.id, `${key}-sub-${j}`]);
					}
				}
				if (keys.length) html = await marking(page, html, keys);
				sink.push({ key, path: [-1], action: 'hover', viewport: viewport.name, added: html.map((h) => ({ into: 'body' as const, before: -1, html: h })) }, ...nested);
				return true;
			};
			const recorded = await triggersIn(page, menu.added.map((a) => a.html).join(''));
			const keys: [id: string, key: string][] = [];
			for (const [k, want] of recorded.entries()) {
				if (want.disabled || !want.id) continue;
				if (await capture([], k, want, `${menu.key}-sub-${k}`, out)) keys.push([want.id, `${menu.key}-sub-${k}`]);
			}
			if (keys.length) marked.push({ ...menu, added: menu.added.map((a) => ({ ...a, html: keys.reduce((h, [id, key]) => h.replace(` id="${id}"`, ` id="${id}" data-mm-key="${key}"`), a.html) })) });
		} catch {
			// a menu that cannot be opened again keeps its submenus closed
		} finally {
			await context.close().catch(() => {});
		}
	}
	await mkdir(dir, { recursive: true });
	await saveMarked(file, route, [...marked, ...out]);
	return [...marked, ...out];
}

/**
 * React Aria ComboBoxes whose button cannot be clicked (none, for a multiple-selection one whose chips are a TagGroup;
 * hidden, while a clear button shows): their popover opens on ArrowDown or typing, which no click shows. Each such
 * input is focused on a fresh page, ArrowDown pressed and what it showed recorded as a reveal keyed by the button's id,
 * else the input's. Cached by route.
 */
export async function captureRacComboInputs(browser: Browser, origin: string, route: string, dir: string): Promise<readonly Reveal[]> {
	const file = join(dir, `${createHash('sha256').update(`rac-combo-inputs:6:${route}`).digest('hex').slice(0, 16)}.json`);
	const cached = await markedCache(file, route);
	if (cached) return cached;
	const out: Reveal[] = [];
	const viewport = VIEWPORTS[0]!;
	const list = async (page: Page) =>
		page.evaluate(() => {
			const pathOf = (el: globalThis.Element) => {
				const path: number[] = [];
				for (let node: globalThis.Element | null = el; node && node !== document.body; node = node.parentElement) path.unshift([...node.parentElement!.children].indexOf(node));
				return path;
			};
			const sigOf = (el: globalThis.Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
			const all = [...document.body.querySelectorAll('*')].filter((e) => !e.closest('template'));
			const button = (i: globalThis.Element) => i.closest('[data-rac]:has(input[role="combobox"])')?.querySelector('button[aria-haspopup="listbox"]');
			return [...document.querySelectorAll<HTMLInputElement>('input[data-rac][role="combobox"]')].filter((i) => i.id && i.getClientRects().length && !button(i)?.getClientRects().length).map((i) => ({ id: i.id, path: pathOf(i), sig: sigOf(i), nth: all.filter((e) => sigOf(e) === sigOf(i)).indexOf(i) }));
		});
	{
		const { context, page } = await fresh(browser, origin, route, viewport);
		const inputs = await list(page).catch(() => []);
		await context.close().catch(() => {});
		for (const input of inputs) {
			const { context, page } = await fresh(browser, origin, route, viewport);
			try {
				await page.evaluate(() => {
					const w = window as unknown as { __mmAdded?: globalThis.Element[]; __mmObserver?: MutationObserver };
					w.__mmAdded = [];
					w.__mmObserver = new MutationObserver((records) => {
						for (const r of records) for (const n of r.addedNodes) if (n instanceof globalThis.Element) w.__mmAdded!.push(n);
					});
					w.__mmObserver.observe(document.body, { childList: true });
				});
				const id = await page.evaluate((path) => {
					let node: globalThis.Element | undefined = document.body;
					for (const i of path) node = node?.children[i];
					node?.setAttribute('data-mm-probe', '');
					// The layer is the button's when there is one (hidden while a value shows its clear button), else the input's.
					return node?.closest('[data-rac]:has(input[role="combobox"])')?.querySelector('button[aria-haspopup="listbox"]')?.id || node?.id;
				}, input.path);
				if (!id) continue;
				// Scrolled to and settled first: the popover closes when the page scrolls.
				await page.locator('[data-mm-probe]').scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
				await settleScroll(page);
				await page.click('[data-mm-probe]', { timeout: 5000 });
				await page.keyboard.press('ArrowDown');
				await page.waitForSelector('[data-trigger="ComboBox"] [role="option"]', { timeout: 8000 }).catch(() => {});
				await quiet(page, 300);
				await markAdded(page);
				const added = await page.evaluate(() => {
					const w = window as unknown as { __mmAdded?: globalThis.Element[]; __mmObserver?: MutationObserver };
					w.__mmObserver?.disconnect();
					return (w.__mmAdded ?? []).filter((n) => n.isConnected && (n.matches('[data-trigger="ComboBox"]') || n.querySelector('[data-trigger="ComboBox"]'))).map((n) => n.outerHTML);
				});
				if (added.length) out.push({ key: id, path: input.path, sig: input.sig, nth: input.nth, action: 'click', viewport: viewport.name, added: added.map((html) => ({ into: 'body' as const, before: -1, html })) });
			} catch {
				// an input that cannot be opened keeps its popover unported
			} finally {
				await context.close().catch(() => {});
			}
		}
	}
	await mkdir(dir, { recursive: true });
	await saveMarked(file, route, out);
	return out;
}

/**
 * Base UI submenus (Menu.SubmenuRoot, in a dropdown, context or menubar menu): a submenu trigger mounts its popup, in
 * its own portal, only once the pointer rests on it, inside a menu no control in the page shows. Each menu a reveal
 * opened is opened again, each submenu trigger in it hovered, and the portal it mounted recorded as a body layer (one
 * level deep). The ids Base UI generates on the client follow the order things mount, so a submenu is keyed by its menu's
 * key and its trigger's place in the menu, and that trigger in the menu's reveal is marked with the key (data-mm-key).
 * Returns those menus' reveals, so marked, and the submenus. Cached by route.
 */
export async function captureBaseSubmenus(browser: Browser, origin: string, route: string, dir: string, reveals: readonly Reveal[]): Promise<readonly Reveal[]> {
	// A submenu's popup is data-nested; the root menu's triggers only.
	const SUB_TRIGGER = '[data-base-ui-portal] [role="menu"]:not([data-nested]) [role^="menuitem"][aria-haspopup="menu"]';
	const menus = reveals.filter((r) => (r.action === 'click' || r.action === 'contextmenu') && r.added.some((a) => a.html.includes('data-base-ui-portal') && /role="menu"/.test(a.html) && /role="menuitem[^"]*"[^>]*aria-haspopup="menu"|aria-haspopup="menu"[^>]*role="menuitem/.test(a.html)));
	if (!menus.length) return [];
	const file = join(dir, `${createHash('sha256').update(`base-submenus:2:${route}|${JSON.stringify(menus.map((m) => [m.sig, m.nth, m.path, m.action]))}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as { route: string; reveals: Reveal[] }, () => undefined);
	if (cached && cached.route === route) return cached.reveals;
	const out: Reveal[] = [];
	const marked: Reveal[] = [];
	const viewport = VIEWPORTS[0]!;
	type Trigger = { readonly id: string; readonly controls: string; readonly disabled: boolean };
	// The submenu triggers of the open menu, or of the reveal's markup when given.
	const triggersIn = (page: Page, html?: string): Promise<Trigger[]> =>
		page.evaluate(
			([selector, markup]) => {
				const root = markup === null ? document : Object.assign(document.createElement('template'), { innerHTML: markup }).content;
				return [...root.querySelectorAll(selector)].map((e) => ({ id: e.id, controls: e.getAttribute('aria-controls') ?? '', disabled: e.hasAttribute('data-disabled') || e.getAttribute('aria-disabled') === 'true' }));
			},
			[SUB_TRIGGER, html ?? null] as const,
		);
	for (const menu of menus) {
		const { context, page } = await fresh(browser, origin, route, viewport);
		try {
			const opened = () => page.locator('[data-base-ui-portal] [role="menu"]').count().then((n) => n > 0);
			const open = async () => {
				const el = (
					await page.evaluateHandle((path) => {
						let node: globalThis.Element | undefined = document.body;
						for (const i of path) node = node?.children[i];
						return node ?? null;
					}, menu.path)
				).asElement();
				if (!el) return false;
				await el.click({ timeout: 2000, button: menu.action === 'contextmenu' ? 'right' : 'left' });
				await quiet(page, 400);
				return opened();
			};
			const recorded = await triggersIn(page, menu.added.map((a) => a.html).join(''));
			const keys: [id: string, key: string][] = [];
			for (const [k, want] of recorded.entries()) {
				if (want.disabled || !want.id) continue;
				if (!(await opened()) && !(await open())) break;
				const mine = (await triggersIn(page))[k];
				if (!mine?.id) break;
				const trigger = page.locator(`[id="${mine.id}"]`);
				const hovered = await trigger.hover({ timeout: 2000 }).then(() => true, () => false);
				// The first item hovered takes focus, which scrolls a menu at the viewport's edge away from the pointer: a
				// second move finds the trigger again, then Base UI opens the submenu once the pointer has rested 100 ms on it.
				if (hovered) {
					await trigger.hover({ timeout: 2000, position: { x: 3, y: 3 } }).catch(() => {});
					await quiet(page, 500);
				}
				const added = await page.evaluate((id) => document.querySelector(`[role="menu"][aria-labelledby="${CSS.escape(id)}"]`)?.closest('[data-base-ui-portal]')?.outerHTML, mine.id);
				const named = (html: string) => [[mine.id, want.id], [mine.controls, want.controls]].reduce((h, [from, to]) => (from && to ? h.split(from).join(to) : h), html);
				const key = `${menu.key}-sub-${k}`;
				if (added) {
					out.push({ key, path: [-1], action: 'hover', viewport: viewport.name, added: [{ into: 'body' as const, before: -1, html: named(added) }] });
					keys.push([want.id, key]);
				}
				// Escape closes the submenu only; the pointer leaves for the next trigger.
				await page.keyboard.press('Escape').catch(() => {});
				await quiet(page, 300);
			}
			if (keys.length) marked.push({ ...menu, added: menu.added.map((a) => ({ ...a, html: keys.reduce((h, [id, key]) => h.replace(` id="${id}"`, ` id="${id}" data-mm-key="${key}"`), a.html) })) });
		} catch {
			// a menu that cannot be opened again keeps its submenus closed
		} finally {
			await context.close().catch(() => {});
		}
	}
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify({ route, reveals: [...marked, ...out] }));
	return [...marked, ...out];
}

/** How deep controls inside revealed content are followed (a file tree's folder in a folder in a folder). */
const NESTED_DEPTH = 3;
/** At most this many nested controls are used on one route. */
const NESTED_MAX = 60;

/**
 * Controls that hold content back inside what another one revealed in place (a file tree's nested folders): each is used on
 * a fresh load with the controls it sits under opened first, to NESTED_DEPTH levels, and recorded like a page's own, its
 * paths as the page then was and `from` the reveal whose content holds it. The reveals come in the order they can be
 * placed: a control's after the one whose content holds it. Cached by route.
 */
export async function captureNestedReveals(browser: Browser, origin: string, route: string, dir: string, reveals: readonly Reveal[]): Promise<readonly Reveal[]> {
	const [selector] = CONTROLS[0]!;
	const inPlace = (r: Reveal) => r.action === 'click' && r.viewport === VIEWPORTS[0]!.name && r.added.some((a) => Array.isArray(a.into) && /aria-expanded="false"/.test(a.html));
	const roots = reveals.filter(inPlace);
	if (!roots.length) return [];
	const file = join(dir, `${createHash('sha256').update(`nested:2:${route}|${JSON.stringify(roots.map((r) => [r.key, r.path]))}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as { route: string; reveals: Reveal[] }, () => undefined);
	if (cached && cached.route === route) return cached.reveals;
	const viewport = VIEWPORTS[0]!;
	const seen = new Set(reveals.map((r) => r.key));
	const out: Reveal[] = [];
	const within = (path: readonly number[], prefix: readonly number[]) => path.length > prefix.length && prefix.every((v, i) => path[i] === v);
	const queue: Reveal[][] = roots.map((r) => [r]);
	while (queue.length && out.length < NESTED_MAX) {
		const chain = queue.shift()!;
		const last = chain[chain.length - 1]!;
		const containers = last.added.flatMap((a) => (Array.isArray(a.into) ? [a.into as readonly number[]] : []));
		// The controls inside the last one's content, found with the chain open.
		const open = async () => {
			const opened = await fresh(browser, origin, route, viewport);
			for (const r of chain) {
				const shown = await reveal(opened.page, { path: [...r.path], key: r.key, sig: r.sig ?? '', nth: r.nth ?? 0, action: 'click', visible: true });
				if (typeof shown === 'string' || !shown.length) {
					await opened.context.close().catch(() => {});
					return undefined;
				}
			}
			return opened;
		};
		let opened = await open();
		if (!opened) continue;
		try {
			const inside = (await candidates(opened.page, [], [[selector, 'click']])).filter((c) => c.visible && !seen.has(c.key) && containers.some((p) => within(c.path, p)));
			for (const [i, c] of inside.entries()) {
				if (out.length >= NESTED_MAX) break;
				// Each from the chain alone: one already opened would move what follows it.
				if (i > 0) {
					await opened.context.close().catch(() => {});
					opened = await open();
					if (!opened) break;
				}
				const added = await reveal(opened.page, c);
				seen.add(c.key);
				if (typeof added === 'string' || !added.length) continue;
				const found: Reveal = { key: c.key, path: c.path, sig: c.sig, nth: c.nth, action: 'click', viewport: viewport.name, added, from: last.key };
				out.push(found);
				if (chain.length < NESTED_DEPTH) queue.push([...chain, found]);
			}
		} catch {
			// a chain that cannot be opened again keeps what it held so far
		} finally {
			await opened?.context.close().catch(() => {});
		}
	}
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify({ route, reveals: out }));
	return out;
}
