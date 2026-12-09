// Markup the old page's script renders at widths other than convert's two captures (1280 and 390 px): the page is
// resized to the widths check measures and to the edges its stylesheets and its script's media queries name, and where a
// width's document differs from its neighbour's, what differs is written into the port as one more copy, shown by CSS
// at that width's range alone.
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { parse } from 'yuku-css';
import { openPage } from '../check/browser.ts';
import { finishAnimations, settle } from '../check/capture.ts';
import { loadPage } from '../check/infrastructure.ts';
import { VIEWPORTS, WIDE_WIDTH } from '../check/types.ts';
import { captureEnv } from './capture-env.ts';
import { attr, body, childrenOf, parseDocument, setAttr, walk, type Document, type Element } from './dom.ts';
import { renameAuthorIds } from './layer-ids.ts';
import { writeRecording } from './recording-file.ts';
import { COPY_MEDIA, copyMedia, layerKey, markCopied, phoneOwnPaths, radioGroups, viewportDiff, type PhoneCopies } from './viewport-copies.ts';

const desktop = VIEWPORTS.find((v) => !v.isMobile)!;
const phone = VIEWPORTS.find((v) => v.isMobile)!;

/** The version of what `captureWidths` records: a recording of another version is taken again. */
export const WIDTH_DOCS = 1;
/** The narrowest and widest widths sampled: an edge outside them is no width a visitor's window has. */
export const SAMPLE_RANGE = { min: 320, max: 2560 } as const;
/** At most this many widths are sampled on a page, the check's own first: each costs a resize and a settle. */
export const MAX_SAMPLES = 24;
/** The mark on a span that holds text one width shows in place of another's: it draws as its text alone. */
export const COPY_TEXT = 'data-mm-text';

/** A range of widths, `lo` included and `hi` not; null where it is unbounded. */
export interface WidthRange {
	readonly lo: number | null;
	readonly hi: number | null;
}

/** One base capture's widths (the desktop's or the phone's), with the documents of the ranges in it that differ from the base. */
export interface WidthBand extends WidthRange {
	/** The viewport whose capture the port writes this band from. */
	readonly base: string;
	/** The base width's document as the resized page shows it: what each state is compared with. */
	readonly reference: string;
	/** Each range of widths showing other markup than its neighbour, with the document at its first sampled width. */
	readonly states: readonly (WidthRange & { readonly html: string })[];
}

/** The markup the old page shows at the widths sampled beside its two captures, as `captureWidths` records it. */
export interface WidthDocs {
	readonly route: string;
	readonly version: number;
	/** Every width sampled, ascending. */
	readonly widths: readonly number[];
	/** The bands with a state of their own; none when every sampled width shows its base's markup. */
	readonly bands: readonly WidthBand[];
	/** Widths left unsampled past MAX_SAMPLES. */
	readonly skipped?: number;
	readonly ms: number;
}

// Runs before the page's own scripts: keeps every media query they ask about.
function watchWidthQueries(): void {
	const w = window as unknown as { __mmWidthQueries?: Set<string> };
	const seen = (w.__mmWidthQueries = new Set<string>());
	const ask = window.matchMedia.bind(window);
	window.matchMedia = (query: string) => {
		seen.add(query);
		return ask(query);
	};
}

// Every media query the page's stylesheets (as the browser parsed them) and its script name.
function mediaQueries(): string[] {
	const out = new Set<string>((window as unknown as { __mmWidthQueries?: Set<string> }).__mmWidthQueries ?? []);
	const add = (list: MediaList | undefined) => list?.mediaText && out.add(list.mediaText);
	const visit = (rules: CSSRuleList | undefined) => {
		for (const rule of rules ?? []) {
			if (rule instanceof CSSMediaRule) add(rule.media);
			if (rule instanceof CSSImportRule) {
				add(rule.media);
				try {
					visit(rule.styleSheet?.cssRules);
				} catch {}
			}
			if ('cssRules' in rule) visit((rule as CSSGroupingRule).cssRules);
		}
	};
	for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]) {
		add(sheet.media);
		try {
			visit(sheet.cssRules);
		} catch {
			// A stylesheet of another origin keeps its rules from the page.
		}
	}
	return [...out];
}

type Css = { readonly type: string; readonly [key: string]: unknown };
const PX_PER = { px: 1, em: 16, rem: 16 } as Readonly<Record<string, number>>;
const WIDTH_FEATURES = new Set(['width', 'inline-size']);
// A width feature as the comparison it makes: `min-width: 600px` is `width >= 600px`.
const FEATURE_OPS: Readonly<Record<string, string>> = { 'min-width': '>=', 'max-width': '<=', width: '=', 'min-inline-size': '>=', 'max-inline-size': '<=', 'inline-size': '=' };
const FLIP: Readonly<Record<string, string>> = { '<': '>', '>': '<', '<=': '>=', '>=': '<=', '=': '=' };

const pxOf = (node: unknown): number | undefined => {
	const n = node as Css | null;
	if (n?.type !== 'Dimension') return undefined;
	const per = PX_PER[String(n.unit).toLowerCase()];
	return per === undefined ? undefined : Math.round(Number(n.value) * per);
};
const isWidth = (node: unknown) => (node as Css | null)?.type === 'Identifier' && WIDTH_FEATURES.has(String((node as Css).name).toLowerCase());

// The widths either side of where `width OP value` turns.
function around(op: string, value: number): number[] {
	if (op === '>=' || op === '<') return [value - 1, value];
	if (op === '>' || op === '<=') return [value, value + 1];
	return [value - 1, value, value + 1];
}

/** The viewport widths either side of each width edge a media query names, read from its parsed form. */
export function widthEdges(query: string): number[] {
	let prelude: unknown;
	try {
		prelude = (parse(`@media ${query} {}`).ast.children[0] as unknown as { prelude?: unknown }).prelude;
	} catch {
		return [];
	}
	const edges: number[] = [];
	const visit = (node: unknown): void => {
		if (!node || typeof node !== 'object') return;
		if (Array.isArray(node)) return node.forEach(visit);
		const n = node as Css;
		if (n.type === 'Feature') {
			const op = FEATURE_OPS[String(n.name).toLowerCase()];
			const value = pxOf(n.value);
			if (op && value !== undefined) edges.push(...around(op, value));
			return;
		}
		if (n.type === 'FeatureRange') {
			const sides: [unknown, unknown, unknown][] = [[n.left, n.leftComparison, n.middle], [n.middle, n.rightComparison, n.right]];
			for (const [a, op, b] of sides) {
				if (typeof op !== 'string') continue;
				if (isWidth(a) && pxOf(b) !== undefined) edges.push(...around(op, pxOf(b)!));
				else if (isWidth(b) && pxOf(a) !== undefined) edges.push(...around(FLIP[op] ?? op, pxOf(a)!));
			}
			return;
		}
		for (const [key, value] of Object.entries(n)) if (key !== 'type') visit(value);
	};
	visit(prelude);
	return edges;
}

/** How far apart two documents' markup is: elements only one holds (a repeated child too) and elements whose own text differs. */
export function widthDistance(a: string, b: string): number {
	if (a === b) return 0;
	let texts = 0;
	const diff = viewportDiff(body(parseDocument(a)), body(parseDocument(b)), undefined, undefined, { repeated: true, texts: () => void texts++ });
	return texts + [...diff.desktop, ...diff.phone.map((p) => p.node)].reduce((n, el) => n + [...walk(el)].length, 0);
}

const documentOf = (page: Page) => page.evaluate(() => `<!DOCTYPE html>${document.documentElement.outerHTML}`);
const inRange = (r: WidthRange, w: number) => (r.lo === null || w >= r.lo) && (r.hi === null || w < r.hi);

/** The bands the port is written in: each base capture's widths, as the phone copies split them. */
export function bandsOf(settled: Readonly<Record<string, string>>, desktopFrom: number | undefined): (WidthRange & { readonly base: string; readonly width: number })[] {
	const own = phoneOwnPaths(settled).length > 0;
	const atDesktop = { base: desktop.name, width: desktop.width };
	if (own && desktopFrom !== undefined) return [{ base: phone.name, width: phone.width, lo: null, hi: desktopFrom }, { ...atDesktop, lo: desktopFrom, hi: null }];
	// The port shows the desktop markup at every width; where the phone's differs and no width it turns at was learned, only wider widths are compared with it.
	const same = settled[phone.name] === undefined || widthDistance(settled[desktop.name]!, settled[phone.name]!) === 0;
	return [{ ...atDesktop, lo: same ? null : desktop.width, hi: null }];
}

/**
 * Loads the old page at the desktop's width, reads the media queries its stylesheets and its script name, and resizes it
 * (as check resizes a page to a width it measures, and back) to the wide width control parity reads and to either side
 * of each width edge; each width's document is compared with its neighbour's, moving out from the base capture of its
 * band, and only the ranges whose markup differs are kept.
 */
export async function captureWidths(browser: Browser, origin: string, route: string, dir: string, settled: Readonly<Record<string, string>>, desktopFrom: number | undefined): Promise<WidthDocs> {
	const file = join(dir, `${createHash('sha256').update(`widths:${route}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as WidthDocs, () => undefined);
	if (cached && cached.route === route && cached.version === WIDTH_DOCS) return cached;
	const started = Date.now();
	const bands = bandsOf(settled, desktopFrom);
	const { context, page } = await openPage(browser, captureEnv(origin), desktop);
	const docs = new Map<number, string>();
	let widths: number[] = [];
	let skipped = 0;
	try {
		await context.addInitScript(watchWidthQueries);
		await loadPage(page, new URL(route, origin).href);
		await settle(page);
		await finishAnimations(page);
		const queries = await page.evaluate(mediaQueries).catch((): string[] => []);
		const bases = new Set(bands.map((b) => b.width));
		const candidates = [...new Set([WIDE_WIDTH, ...queries.flatMap(widthEdges)])].filter((w) => w >= SAMPLE_RANGE.min && w <= SAMPLE_RANGE.max && !bases.has(w) && bands.some((b) => inRange(b, w)));
		widths = candidates.slice(0, MAX_SAMPLES).sort((a, b) => a - b);
		skipped = candidates.length - widths.length;
		if (widths.length) {
			docs.set(desktop.width, await documentOf(page));
			const at = async (width: number) => {
				await page.setViewportSize({ width, height: desktop.height });
				await settle(page);
				await finishAnimations(page);
				const html = await documentOf(page);
				await page.setViewportSize({ width: desktop.width, height: desktop.height });
				await settle(page);
				return html;
			};
			for (const width of [...bases].filter((w) => w !== desktop.width)) docs.set(width, await at(width));
			for (const width of widths) docs.set(width, await at(width));
		}
	} finally {
		await context.close().catch(() => {});
	}
	const kept: WidthBand[] = [];
	for (const band of bands) {
		const reference = docs.get(band.width);
		if (reference === undefined) continue;
		const inBand = widths.filter((w) => inRange(band, w));
		const states: (WidthRange & { html: string })[] = [];
		// Out from the base width: a width whose document differs from the one before it starts a range, which runs to the next such width.
		const out = (sampled: readonly number[], up: boolean) => {
			const starts: { width: number; html: string }[] = [];
			let previous = reference;
			for (const width of sampled) {
				const html = docs.get(width)!;
				if (widthDistance(previous, html) > 0) starts.push({ width, html });
				previous = html;
			}
			starts.forEach((s, i) => {
				const next = starts[i + 1];
				const range = up ? { lo: s.width, hi: next ? next.width : band.hi } : { lo: next ? next.width + 1 : band.lo, hi: s.width + 1 };
				if (widthDistance(reference, s.html) > 0) states.push({ ...range, html: s.html });
			});
		};
		out(inBand.filter((w) => w > band.width), true);
		out(inBand.filter((w) => w < band.width).reverse(), false);
		if (states.length) kept.push({ base: band.base, lo: band.lo, hi: band.hi, reference, states });
	}
	const recorded: WidthDocs = { route, version: WIDTH_DOCS, widths, bands: kept, ...(skipped ? { skipped } : {}), ms: Date.now() - started };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(recorded));
	return recorded;
}

interface Range {
	readonly lo: number;
	readonly hi: number;
}

const toRange = (r: WidthRange): Range => ({ lo: r.lo ?? -Infinity, hi: r.hi ?? Infinity });
const ALL: Range = { lo: -Infinity, hi: Infinity };

// The ranges sorted, with touching ones joined.
function merged(ranges: readonly Range[]): Range[] {
	const out: Range[] = [];
	for (const r of [...ranges].filter((r) => r.hi > r.lo).sort((a, b) => a.lo - b.lo)) {
		const last = out[out.length - 1];
		if (last && r.lo <= last.hi) out[out.length - 1] = { lo: last.lo, hi: Math.max(last.hi, r.hi) };
		else out.push(r);
	}
	return out;
}

// What of `from` the ranges `less` leave.
function without(from: readonly Range[], less: readonly Range[]): Range[] {
	let out = merged(from);
	for (const cut of merged(less))
		out = out.flatMap((r) => [...(cut.lo > r.lo ? [{ lo: r.lo, hi: Math.min(r.hi, cut.lo) }] : []), ...(cut.hi < r.hi ? [{ lo: Math.max(r.lo, cut.hi), hi: r.hi }] : [])]).filter((r) => r.hi > r.lo);
	return out;
}

/** The media query that holds at exactly these widths: each range's lower width included and its upper one not. */
export function rangesMedia(ranges: readonly Range[]): string {
	const list = merged(ranges);
	if (!list.length) return 'not all';
	return list.map((r) => [...(r.lo > -Infinity ? [`(min-width: ${r.lo}px)`] : []), ...(r.hi < Infinity ? [`(max-width: ${r.hi - 0.02}px)`] : [])].join(' and ') || 'all').join(', ');
}

interface Insert {
	readonly node: Element;
	readonly parent: Element;
	readonly before: Element | null;
	readonly key: string;
	readonly ranges: Range[];
	readonly first: number;
}

export interface WidthCopies {
	/** Writes the copies into the document; returns the CSS that shows each at its widths. Called after the phone copies are written. */
	readonly write: () => string | undefined;
	/** How many subtrees and texts are written. */
	readonly count: number;
}

/**
 * The other widths' subtrees for the desktop document `doc` a page is written from, read before anything changes that
 * document, as `phoneCopies` reads the phone's. Each band's states are paired with the band's reference document and
 * that with the base capture the port is written from (the desktop document, or the phone's through its copies), so a
 * difference the resize alone makes is no copy. Nothing when no band holds a state.
 */
export function widthCopies(doc: Document, recorded: WidthDocs | undefined, copies: PhoneCopies | undefined, desktopFrom: number | undefined): WidthCopies | undefined {
	if (!recorded?.bands.length) return undefined;
	const root = body(doc);
	const hidden = new Map<Element, Range[]>();
	const inserts: Insert[] = [];
	const textHidden = new Map<Element, Range[]>();
	const textShown: { parent: Element; text: string; ranges: Range[] }[] = [];
	for (const band of recorded.bands) {
		const base = band.base === desktop.name ? root : copies?.phone;
		if (!base) continue;
		const toPort = band.base === desktop.name ? (el: Element) => el : (el: Element) => copies!.desktopOf(el);
		const reference = body(parseDocument(band.reference));
		const inBase = new Map<Element, Element>();
		viewportDiff(base, reference, undefined, (r, b) => inBase.set(r, b));
		const portOf = (el: Element) => {
			const b = inBase.get(el);
			return b && toPort(b);
		};
		for (const state of band.states) {
			const range = toRange(state);
			const texts: [Element, Element][] = [];
			const diff = viewportDiff(reference, body(parseDocument(state.html)), undefined, undefined, { repeated: true, texts: (d, r) => void texts.push([r, d]) });
			for (const el of diff.desktop) {
				const port = portOf(el);
				if (port) hidden.set(port, [...(hidden.get(port) ?? []), range]);
			}
			for (const { node, parent, before } of diff.phone) {
				const at = portOf(parent);
				if (!at) continue;
				const next = before ? (portOf(before) ?? null) : null;
				const key = layerKey(node);
				const same = inserts.find((i) => i.parent === at && i.before === next && i.key === key);
				if (same) same.ranges.push(range);
				else inserts.push({ node, parent: at, before: next, key, ranges: [range], first: range.lo });
			}
			for (const [r, d] of texts) {
				const port = portOf(r);
				if (!port) continue;
				textHidden.set(port, [...(textHidden.get(port) ?? []), range]);
				const text = childrenOf(d).filter((n) => n.nodeName === '#text').map((n) => (n as unknown as { value: string }).value).join('');
				const same = textShown.find((t) => t.parent === port && t.text === text);
				if (same) same.ranges.push(range);
				else if (text.trim()) textShown.push({ parent: port, text, ranges: [range] });
			}
		}
	}
	const count = hidden.size + inserts.length + textShown.length;
	if (!count) return undefined;
	const write = () => {
		const queries = new Map<string, Range[]>();
		const mark = (el: Element, ranges: readonly Range[]) => {
			const query = rangesMedia(ranges);
			setAttr(el, COPY_MEDIA, query);
			queries.set(query, merged(ranges));
		};
		// Where an element hidden at a range is already a phone copy's or the desktop's own, it keeps to that copy's widths.
		const media = desktopFrom !== undefined ? copyMedia(desktopFrom) : undefined;
		const ownRange = (el: Element): Range | undefined => {
			const query = attr(el, COPY_MEDIA);
			if (query === undefined) return ALL;
			if (media && query === media.desktop) return { lo: desktopFrom!, hi: Infinity };
			if (media && query === media.phone) return { lo: -Infinity, hi: desktopFrom! };
			return undefined;
		};
		for (const [el, ranges] of hidden) {
			const own = ownRange(el);
			if (own && rangesMedia(without([own], ranges)) !== rangesMedia([own])) mark(el, without([own], ranges));
		}
		const used = new Set<string>();
		for (const el of walk(root)) if (attr(el, 'id')) used.add(attr(el, 'id')!);
		const groups = radioGroups([root]);
		for (const { node, parent, before, ranges, first } of inserts) {
			const els = [...walk(node)];
			const rename = new Map<string, string>();
			const suffix = `w${Number.isFinite(first) ? first : 0}`;
			for (const el of els) {
				const id = attr(el, 'id');
				if (!id || !used.has(id) || rename.has(id)) continue;
				let name = `${id}-${suffix}`;
				for (let n = 2; used.has(name); n++) name = `${id}-${suffix}-${n}`;
				used.add(name);
				rename.set(id, name);
			}
			renameAuthorIds(els, rename);
			for (const el of els) if (el.tagName === 'input' && attr(el, 'type')?.toLowerCase() === 'radio' && groups.has(attr(el, 'name') ?? '')) setAttr(el, 'name', `${attr(el, 'name')}-${suffix}`);
			markCopied(els);
			mark(node, ranges);
			const kids = childrenOf(parent);
			const at = before && before.parentNode === parent ? kids.indexOf(before) : -1;
			node.parentNode = parent;
			kids.splice(at < 0 ? kids.length : at, 0, node);
		}
		const span = (parent: Element, text: string, ranges: readonly Range[]): Element => {
			const el = { nodeName: 'span', tagName: 'span', attrs: [{ name: COPY_TEXT, value: '' }], namespaceURI: parent.namespaceURI, childNodes: [], parentNode: parent } as unknown as Element;
			childrenOf(el).push({ nodeName: '#text', value: text, parentNode: el } as unknown as Element);
			mark(el, ranges);
			return el;
		};
		for (const [el, ranges] of textHidden) {
			const kids = childrenOf(el);
			kids.forEach((n, i) => {
				const value = n.nodeName === '#text' ? (n as unknown as { value: string }).value : '';
				if (value.trim()) kids[i] = span(el, value, without([ALL], ranges));
			});
		}
		for (const { parent, text, ranges } of textShown) childrenOf(parent).push(span(parent, text, ranges));
		const css = [...queries].map(([query, ranges]) => `@media ${rangesMedia(without([ALL], ranges))} { [${COPY_MEDIA}="${query}"] { display: none !important; } }`);
		if (textHidden.size || textShown.length) css.push(`[${COPY_TEXT}] { display: contents; }`);
		return css.join('\n');
	};
	return { write, count };
}
