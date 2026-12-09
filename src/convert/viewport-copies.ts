// Subtrees an old page's script mounts at only one of the captured widths, written into the port both, each shown by CSS at its own widths.
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { openPage } from '../check/browser.ts';
import { finishAnimations, settle } from '../check/capture.ts';
import { loadPage } from '../check/infrastructure.ts';
import { VIEWPORTS, type Viewport } from '../check/types.ts';
import { captureEnv } from './capture-env.ts';
import { parseFragment } from 'parse5';
import { attr, body, childrenOf, elementChildren, isElement, parseDocument, setAttr, walk, type Document, type Element } from './dom.ts';
import { renameAuthorIds } from './layer-ids.ts';
import type { Binding } from './tsrx.ts';
import { markWidthClasses, type WidthClasses } from './width-classes.ts';
import { writeRecording } from './recording-file.ts';

const desktopName = VIEWPORTS.find((v) => !v.isMobile)!.name;
const phoneName = VIEWPORTS.find((v) => v.isMobile)!.name;

/** The attribute on each copy's top element: the media query under which that copy is the live one. */
export const COPY_MEDIA = 'data-mm-media';

// Elements that draw nothing: never a subtree a viewport shows.
const INERT = new Set(['script', 'style', 'link', 'meta', 'template', 'noscript', 'base', 'title']);
// Elements a visitor sees or uses even with no text in them.
const DRAWN = new Set(['img', 'svg', 'picture', 'video', 'canvas', 'iframe', 'input', 'button', 'select', 'textarea', 'a', 'label', 'hr']);

const texts = new WeakMap<Element, string>();
function textOf(el: Element): string {
	const known = texts.get(el);
	if (known !== undefined) return known;
	const text = childrenOf(el)
		.map((n) => (n.nodeName === '#text' ? (n as unknown as { value: string }).value : isElement(n) && n.tagName !== 'template' ? textOf(n) : ''))
		.join('');
	texts.set(el, text);
	return text;
}

// The capture's signature (tag, data-slot, text), as convert's locator pairs elements across documents.
const sigOf = (el: Element) => `${el.tagName}|${attr(el, 'data-slot') ?? ''}|${textOf(el).trim().replace(/\s+/g, ' ').slice(0, 60)}`;

const shapes = new WeakMap<Element, string>();
// The element tree's tags and the component part each element renders (its data-slot) alone: two subtrees alike in it
// differ only by attributes and text. A part is no attribute: a Dialog's trigger at one width and a Drawer's at the
// other (a source choosing its component by the window's width) are two elements, each opening its own layer.
function shapeOf(el: Element): string {
	const known = shapes.get(el);
	if (known !== undefined) return known;
	const kids = drawnChildren(el).map(shapeOf).join(',');
	const shape = createHash('sha1').update(`${el.tagName}${slotOf(el)}(${kids})`).digest('base64url');
	shapes.set(el, shape);
	return shape;
}

const slotOf = (el: Element) => { const slot = attr(el, 'data-slot'); return slot ? `[${slot}]` : ''; };
const drawnChildren = (el: Element): Element[] => childrenOf(el).filter((n): n is Element => isElement(n) && !INERT.has(n.tagName));
const classesOf = (el: Element) => new Set((attr(el, 'class') ?? '').split(' ').filter(Boolean));

// How surely two children at one anchor are one element: 0 when they are two.
function pairing(a: Element, b: Element): number {
	if (a.tagName !== b.tagName || slotOf(a) !== slotOf(b)) return 0;
	if (shapeOf(a) === shapeOf(b)) return sigOf(a) === sigOf(b) ? 4 : 3;
	if (attr(a, 'id') && attr(a, 'id') === attr(b, 'id')) return 3;
	const ca = classesOf(a);
	const cb = classesOf(b);
	if (!ca.size && !cb.size) return 1;
	return [...ca].some((c) => cb.has(c)) ? 2 : 0;
}

// The best pairing of two child lists in order (a weighted longest common subsequence).
function align(as: readonly Element[], bs: readonly Element[]): [number, number][] {
	const n = as.length;
	const m = bs.length;
	const score = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
	for (let i = n - 1; i >= 0; i--)
		for (let j = m - 1; j >= 0; j--) {
			const s = pairing(as[i]!, bs[j]!);
			score[i]![j] = Math.max(score[i + 1]![j]!, score[i]![j + 1]!, s ? s + score[i + 1]![j + 1]! : 0);
		}
	const pairs: [number, number][] = [];
	for (let i = 0, j = 0; i < n && j < m; ) {
		const s = pairing(as[i]!, bs[j]!);
		if (s && score[i]![j] === s + score[i + 1]![j + 1]!) pairs.push([i++, j++]);
		else if (score[i + 1]![j]! >= score[i]![j + 1]!) i++;
		else j++;
	}
	return pairs;
}

// A subtree a visitor can see something of: text, or an element drawn without text.
const substantial = (el: Element) => textOf(el).trim().length > 0 || [...walk(el)].some((x) => DRAWN.has(x.tagName));

export interface ViewportDiff {
	/** Subtrees only the desktop document has. */
	readonly desktop: readonly Element[];
	/** Subtrees only the phone document has, each with the desktop element it goes into and the one it goes before. */
	readonly phone: readonly { readonly node: Element; readonly parent: Element; readonly before: Element | null }[];
}

const SVG = 'http://www.w3.org/2000/svg';

// The text an element holds itself, outside its child elements, with runs of white space as one.
const ownText = (el: Element): string =>
	childrenOf(el)
		.map((n) => (n.nodeName === '#text' ? (n as unknown as { value: string }).value : ' '))
		.join('')
		.replace(/\s+/g, ' ')
		.trim();

export interface DiffOptions {
	/** Called for each pair of elements whose own text differs (the second document's element first). */
	readonly texts?: (phone: Element, desktop: Element) => void;
	/** One more or fewer of a repeated child is a subtree of its own too (a toolbar that shows more of its tools when wider), except inside an SVG drawing (a chart's ticks). */
	readonly repeated?: boolean;
}

/**
 * The whole subtrees present in only one of two documents, at anchors both share: children are paired by tag and
 * component part (data-slot), then by same markup, id or a shared class, so a difference of other attributes, classes or
 * text alone is never one.
 */
export function viewportDiff(desktop: Element, phone: Element, covered: (el: Element) => boolean = () => false, pair?: (phone: Element, desktop: Element) => void, also: DiffOptions = {}): ViewportDiff {
	const desktopOnly: Element[] = [];
	const phoneOnly: { node: Element; parent: Element; before: Element | null }[] = [];
	const paired = (a: Element, b: Element) => {
		pair?.(b, a);
		if (also.texts && ownText(a) !== ownText(b)) also.texts(b, a);
	};
	const same = (a: Element, b: Element): void => {
		paired(a, b);
		const bs = drawnChildren(b);
		drawnChildren(a).forEach((x, i) => same(x, bs[i]!));
	};
	const visit = (a: Element, b: Element) => {
		if (shapeOf(a) === shapeOf(b)) return (pair || also.texts) && same(a, b);
		paired(a, b);
		const as = drawnChildren(a);
		const bs = drawnChildren(b);
		const pairs = align(as, bs);
		const matchedA = new Set(pairs.map(([i]) => i));
		const matchedB = new Map(pairs.map(([i, j]) => [j, i]));
		// One more or fewer of a repeated child (a chart's ticks, a list's items) is the list's length, not another subtree.
		const kinds = new Set(pairs.map(([i]) => `${as[i]!.tagName} ${attr(as[i]!, 'class') ?? ''}`));
		const own = (x: Element) => substantial(x) && !covered(x) && ((also.repeated && x.namespaceURI !== SVG) || !kinds.has(`${x.tagName} ${attr(x, 'class') ?? ''}`));
		as.forEach((x, i) => !matchedA.has(i) && own(x) && desktopOnly.push(x));
		let next = 0;
		bs.forEach((y, j) => {
			const at = matchedB.get(j);
			if (at !== undefined) next = at + 1;
			else if (own(y)) phoneOnly.push({ node: y, parent: a, before: as[next] ?? null });
		});
		for (const [i, j] of pairs) visit(as[i]!, bs[j]!);
	};
	visit(desktop, phone);
	return { desktop: desktopOnly, phone: phoneOnly };
}

/** How many elements the two documents' one-side subtrees hold: 0 when they show the same markup. */
export function viewportDistance(a: string, b: string): number {
	if (a === b) return 0;
	const diff = viewportDiff(body(parseDocument(a)), body(parseDocument(b)));
	return [...diff.desktop, ...diff.phone.map((p) => p.node)].reduce((n, el) => n + [...walk(el)].length, 0);
}

/** The width at which the old page switches from its phone markup to its desktop markup, as learned by `learnBreakpoint`. */
export interface Breakpoint {
	readonly route: string;
	/** The narrowest width that shows the desktop markup; absent when no width between the captures could be told. */
	readonly desktopFrom?: number;
	/** How the probes reached each width: by resizing one loaded page, or by loading the page at each width. */
	readonly mode?: 'resize' | 'reload';
	readonly probes: number;
	readonly ms: number;
	/** Why the width was not learned. */
	readonly unknown?: string;
}

/** The bisection's bound: 10 halvings tell any width between 390 and 1280 to the pixel. */
export const BISECT_STEPS = 10;

const documentOf = (page: Page) => page.evaluate(() => `<!DOCTYPE html>${document.documentElement.outerHTML}`);

/**
 * Bisects the widths between the phone and desktop captures for the one at which the old page's markup turns from
 * the phone document into the desktop one: first by resizing one loaded page, and when that page does not render its
 * phone markup at the phone's width, by loading the page at each width.
 */
export async function learnBreakpoint(browser: Browser, origin: string, route: string, dir: string, settled: Readonly<Record<string, string>>): Promise<Breakpoint> {
	const file = join(dir, `${createHash('sha256').update(`breakpoint:${route}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as Breakpoint, () => undefined);
	if (cached && cached.route === route) return cached;
	const desktop = VIEWPORTS.find((v) => !v.isMobile)!;
	const phone = VIEWPORTS.find((v) => v.isMobile)!;
	const started = Date.now();
	const ends = { desktop: settled[desktop.name]!, phone: settled[phone.name]! };
	const side = (html: string): 'desktop' | 'phone' | undefined => {
		const toDesktop = viewportDistance(html, ends.desktop);
		const toPhone = viewportDistance(html, ends.phone);
		return toDesktop < toPhone ? 'desktop' : toPhone < toDesktop ? 'phone' : undefined;
	};
	let probes = 0;
	const at = (viewport: Viewport, width: number): Viewport => ({ ...viewport, width });
	const loaded = async (width: number): Promise<string> => {
		const { context, page } = await openPage(browser, captureEnv(origin), at(desktop, width));
		try {
			await loadPage(page, new URL(route, origin).href);
			await settle(page);
			await finishAnimations(page);
			return await documentOf(page);
		} finally {
			await context.close().catch(() => {});
		}
	};
	const result = await (async (): Promise<Omit<Breakpoint, 'route' | 'ms' | 'probes'>> => {
		const { context, page } = await openPage(browser, captureEnv(origin), desktop);
		let mode: 'resize' | 'reload' = 'resize';
		try {
			await loadPage(page, new URL(route, origin).href);
			await settle(page);
			const resized = async (width: number) => {
				await page.setViewportSize({ width, height: desktop.height });
				await settle(page);
				await finishAnimations(page);
				return documentOf(page);
			};
			const probe = (width: number) => {
				probes++;
				return mode === 'resize' ? resized(width) : loaded(width);
			};
			if (side(await probe(phone.width)) !== 'phone') {
				mode = 'reload';
				if (side(await probe(phone.width)) !== 'phone') return { mode, unknown: `the page shows its ${phone.name} markup at ${phone.width} px only on a ${phone.name} device, not at that width` };
			}
			// Markup that a load shows or not by chance (an image that had loaded) is no width's: the desktop width must show the desktop markup again.
			if (side(await probe(desktop.width)) !== 'desktop') return { mode, unknown: `the ${desktop.name} markup did not come back at ${desktop.width} px` };
			let lo = phone.width;
			let hi = desktop.width;
			for (let step = 0; hi - lo > 1 && step < BISECT_STEPS; step++) {
				const mid = Math.floor((lo + hi) / 2);
				const shows = side(await probe(mid));
				if (shows === 'phone') lo = mid;
				else if (shows === 'desktop') hi = mid;
				else return { mode, unknown: `at ${mid} px the page shows neither capture's markup` };
			}
			return { desktopFrom: hi, mode };
		} finally {
			await context.close().catch(() => {});
		}
	})();
	const learned: Breakpoint = { route, ...result, probes, ms: Date.now() - started };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(learned));
	return learned;
}

/** The media query under which each side's copy is the live one. */
export const copyMedia = (desktopFrom: number) => ({ desktop: `(min-width: ${desktopFrom}px)`, phone: `(max-width: ${desktopFrom - 0.02}px)` });

/** Hides each copy where its media query does not apply, so the first paint is right with no script. */
export function copyCss(desktopFrom: number): string {
	const media = copyMedia(desktopFrom);
	return Object.values(media)
		.map((q) => `@media not all and ${q} { [${COPY_MEDIA}="${q}"] { display: none !important; } }`)
		.join('\n');
}

const inCopy = new WeakSet<Element>();

/** Whether the element was written from the phone document: convert's locators find the desktop element a capture names. */
export const inPhoneCopy = (el: Element): boolean => inCopy.has(el);

/** Marks elements written from another width's document than the desktop one, as the phone copies' are (`inPhoneCopy`). */
export const markCopied = (els: Iterable<Element>): void => {
	for (const el of els) inCopy.add(el);
};

/**
 * Writes the phone document's own subtrees into the desktop one (`root`, the desktop body as parsed) where they mounted,
 * each copy's top marked with the media query it is live under; ids a phone copy holds that the page holds too are
 * made its own, with the references inside the copy following. Returns the CSS that shows each copy at its widths.
 */
export function writeCopies(root: Element, diff: ViewportDiff, desktopFrom: number): string | undefined {
	if (!diff.desktop.length && !diff.phone.length) return undefined;
	const media = copyMedia(desktopFrom);
	for (const el of diff.desktop) setAttr(el, COPY_MEDIA, media.desktop);
	const groups = radioGroups([root]);
	const used = new Set<string>();
	for (const el of walk(root)) if (attr(el, 'id')) used.add(attr(el, 'id')!);
	const rename = new Map<string, string>();
	for (const { node } of diff.phone)
		for (const el of walk(node)) {
			const id = attr(el, 'id');
			if (!id || !used.has(id) || rename.has(id)) continue;
			let name = `${id}-${phoneName}`;
			for (let n = 2; used.has(name); n++) name = `${id}-${phoneName}-${n}`;
			used.add(name);
			rename.set(id, name);
		}
	for (const { node, parent, before } of diff.phone) {
		const els = [...walk(node)];
		for (const el of els) inCopy.add(el);
		renameAuthorIds(els, rename);
		for (const el of els) {
			const own = phoneRadioName(el, groups, [node]);
			if (own) setAttr(el, 'name', own);
		}
		setAttr(node, COPY_MEDIA, media.phone);
		const kids = childrenOf(parent);
		const at = before && before.parentNode === parent ? kids.indexOf(before) : -1;
		node.parentNode = parent;
		kids.splice(at < 0 ? kids.length : at, 0, node);
	}
	return copyCss(desktopFrom);
}

const isRadio = (el: Element) => el.tagName === 'input' && attr(el, 'type')?.toLowerCase() === 'radio' && Boolean(attr(el, 'name'));

export function radioGroups(tops: Iterable<Element>): Set<string> {
	const out = new Set<string>();
	for (const top of tops) for (const el of walk(top)) if (isRadio(el)) out.add(attr(el, 'name')!);
	return out;
}

/** A phone radio's own name when the desktop side holds its group: radios of one name and form owner are one group. */
export function phoneRadioName(el: Element, taken: ReadonlySet<string>, tops: readonly Element[]): string | undefined {
	if (!isRadio(el) || !taken.has(attr(el, 'name')!)) return undefined;
	for (let at: Element | undefined = el; at && 'tagName' in at; at = tops.includes(at) ? undefined : (at.parentNode as Element | undefined)) if (at.tagName === 'form') return undefined;
	return `${attr(el, 'name')}-${phoneName}`;
}

/** Whether the phone's settled document holds a subtree the desktop one lacks: the routes whose breakpoint is learned. */
export const viewportsDiffer = (settled: Readonly<Record<string, string>>): boolean => phoneOwnPaths(settled).length > 0;

/** Where in the phone's settled document (element child indices from its body) each subtree only it holds is. */
export function phoneOwnPaths(settled: Readonly<Record<string, string>>): number[][] {
	const desktop = settled[desktopName];
	const phone = settled[phoneName];
	if (desktop === undefined || phone === undefined || desktop === phone) return [];
	const root = body(parseDocument(phone));
	return viewportDiff(body(parseDocument(desktop)), root).phone.map(({ node }) => {
		const path: number[] = [];
		for (let el = node; el !== root; el = el.parentNode as Element) path.unshift(elementChildren(el.parentNode as Element).indexOf(el));
		return path;
	});
}

/** Whether a control's path lies inside one of the phone's own subtrees. */
export const underPaths = (paths: readonly (readonly number[])[], path: readonly number[]): boolean => paths.some((p) => p.length <= path.length && p.every((v, i) => path[i] === v));

export interface PhoneCopies {
	readonly write: () => string | undefined;
	readonly phone: Element;
	readonly desktopOf: (el: Element) => Element | undefined;
	/** The top elements of the subtrees only the phone document holds, the copies `write` puts in. */
	readonly own: readonly Element[];
	/** The classes `write` found each side alone gives an element both show. */
	readonly widths: WidthClasses;
}

/**
 * The phone document's own subtrees for the desktop document `doc` a page is written from, read before anything changes
 * that document; `write` puts them in. Nothing when the breakpoint is unknown or the documents show the same subtrees.
 * `layers` is the markup reveals recorded: what a control shows is its layer's, never a copy. `phone` is the phone
 * document's body, whose elements `desktopOf` maps to the element the port writes for them, before and after `write`:
 * a copy's own, or the desktop element it pairs with.
 */
export function phoneCopies(doc: Document, settled: Readonly<Record<string, string>>, breakpoint: Breakpoint | undefined, layers: readonly string[]): PhoneCopies | undefined {
	const phone = settled[phoneName];
	if (breakpoint?.desktopFrom === undefined || phone === undefined || settled[desktopName] === phone) return undefined;
	const from = breakpoint.desktopFrom;
	const shown = new Set(layers.flatMap((html) => childrenOf(parseFragment(html) as unknown as Element).filter(isElement).map(layerKey)));
	const root = body(doc);
	const phoneRoot = body(parseDocument(phone));
	const desktopOf = new Map<Element, Element>();
	const diff = viewportDiff(root, phoneRoot, (el) => shown.has(layerKey(el)), (b, a) => desktopOf.set(b, a));
	if (!diff.phone.length) return undefined;
	const own = new Set(diff.phone.flatMap(({ node }) => [...walk(node)]));
	const widths: WidthClasses = { desktopFrom: from, phone: new Set(), desktop: new Set() };
	const write = () => {
		for (const [p, d] of desktopOf) markWidthClasses(d, p, widths);
		return writeCopies(root, diff, from);
	};
	return { write, phone: phoneRoot, desktopOf: (el) => (own.has(el) ? el : desktopOf.get(el)), own: diff.phone.map(({ node }) => node), widths };
}

// A layer's markup as the phone page shows it: its element tree and its signature, so a look-alike top element is not it.
export const layerKey = (el: Element) => `${shapeOf(el)}|${sigOf(el)}`;

/** The media query of the viewport copy an element sits in; undefined outside every copy. */
export function copyOf(el: Element): string | undefined {
	for (let at: Element | null = el; at && 'tagName' in at; at = at.parentNode as Element | null) {
		const query = attr(at, COPY_MEDIA);
		if (query !== undefined) return query;
	}
	return undefined;
}

/** The page state that is true while a copy's media query applies, named from the query so every arm inside the copy names it alike. */
export const copyState = (query: string): string => `vc${createHash('sha256').update(query).digest('hex').slice(0, 8)}`;

/**
 * The arms a state inserts inside a viewport copy render only while that copy is the live one, as the old page renders only the
 * layout for its width: what a press inserts in the hidden copy (the desktop toolbar's panel, when a phone presses the phone
 * toolbar's tool that both drive) is not rendered at all. Each copy whose arms are gated gets a page state, true at first so the
 * page as built holds what it holds now, set from matchMedia once a copy shows and again whenever the width crosses the query.
 * A page whose copies hold no arms gets nothing, and runs nothing at load.
 */
export class LiveCopies {
	private readonly bindings = new Map<Element, Binding>();
	// Each page root's gated queries: an arm is gated only on a state its own page declares.
	private readonly gated = new Map<Element, Set<string>>();

	/** Plans the states for the copies under `root` that hold one of `armsAt` (the elements arms are inserted into); the number of copies gated. */
	add(root: Element, armsAt: Iterable<Element>): number {
		const copies = [...walk(root)].filter((el) => attr(el, COPY_MEDIA) !== undefined);
		if (!copies.length) return 0;
		const inside = new Set(copies);
		const gated = new Set<string>();
		for (const el of armsAt) {
			const query = copyOf(el);
			if (query === undefined) continue;
			// Only arms under this page's own copies.
			for (let at: Element | null = el; at && 'tagName' in at; at = at.parentNode as Element | null) if (inside.has(at)) gated.add(query);
		}
		if (!gated.size) return 0;
		this.gated.set(root, gated);
		const queries = [...gated].sort();
		const follow = queries.map((q) => `{ const list = matchMedia(${JSON.stringify(q)}); ${copyState(q)} = list.matches; list.addEventListener("change", (event) => { ${copyState(q)} = event.matches; }); }`).join(' ');
		this.bindings.set(root, { declare: queries.map((q) => `let ${copyState(q)} = state(true);`) });
		const live = copies.filter((el) => gated.has(attr(el, COPY_MEDIA)!));
		for (const el of live) this.bindings.set(el, { extra: [`onVisible={() => { ${follow} }}`] });
		return live.length;
	}

	bind(el: Element): Binding | undefined {
		return this.bindings.get(el);
	}

	/** The extra condition an arm inserted into `el` takes: its copy's state, when the copy is gated. */
	gate(el: Element): string | undefined {
		const query = copyOf(el);
		if (query === undefined) return undefined;
		for (let at: Element | null = el; at && 'tagName' in at; at = at.parentNode as Element | null) if (this.gated.get(at)?.has(query)) return copyState(query);
		return undefined;
	}
}
