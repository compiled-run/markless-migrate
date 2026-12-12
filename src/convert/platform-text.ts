// The port's text written for each class of platform the original writes differently (platforms.ts records what it learns
// from): a span per class for text, every class's value for a text-bearing attribute, and the head script that picks the
// visitor's class before the first paint.
import { AsyncLocalStorage } from 'node:async_hooks';
import { parseFragment } from 'parse5';
import { childrenOf, isElement, isText, replaceWith, type Element, type Node, type ParentNode } from './dom.ts';

/** What the platforms recorder (platforms.ts) records of a route: here, so writing platform text needs nothing of the recorder's. */
export interface PlatformCapture {
	readonly route: string;
	/** The page's texts (platformTexts), loaded as each pinned platform. */
	readonly pinned: readonly { readonly platform: string; readonly texts: readonly string[] }[];
	/** Each declared state's texts, reached under the platforms standing for the classes the loads fell into (a Mac and Windows always among them). */
	readonly states: readonly { readonly platform: string; readonly states: readonly { readonly name: string; readonly texts: readonly string[] }[] }[];
}

/** The platforms that saw the same text, and the text each class writes where the classes differ. */
export interface PlatformText {
	/** Each class: the pinned platforms that saw its text. The first class is the one the port's markup is written in. */
	readonly classes: readonly (readonly string[])[];
	/** A whole text (a text node or an attribute value) as each class writes it, by class index, where the classes differ. */
	readonly exact: readonly (readonly string[])[];
	/** A word as each class writes it (["Cmd", "Ctrl"]): only words that changed alike wherever they were seen to differ. */
	readonly words: readonly (readonly string[])[];
	/**
	 * A text or a word that changed otherwise in different places, or stayed itself in some (a Mac's "Option" is "Shift"
	 * after "Cmd" in one shortcut and "Alt" in another), as each class writes it beside the text or word before it, after
	 * it, or both: only where it changed alike everywhere it was seen beside them.
	 */
	readonly around: readonly Around[];
}

/** A text (`whole`) or a word as each class writes it (`row`, by class index) where the one before it is `before` and the one after it `after`. */
export interface Around {
	readonly whole: boolean;
	readonly before?: string;
	readonly after?: string;
	readonly row: readonly string[];
}

/** What a text or word is read beside, from the narrowest: itself, the one before it, the one after it, both. */
const SIDES = [[false, false], [true, false], [false, true], [true, true]] as const;

/** The attributes whose value is text a person reads or hears: written by platform as text nodes are. */
export const PLATFORM_TEXT_ATTRIBUTES: ReadonlySet<string> = new Set(['title', 'aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'placeholder', 'alt', 'label']);

const WORDS = /[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu;
const isWord = (w: string) => /[\p{L}\p{N}]/u.test(w);

/**
 * What a capture says about the page's platform text. The platforms whose texts (the page as loaded, then each declared
 * state) are alike form a class; undefined when there is one class, or when the page convert writes from (`host`, the texts
 * of its own capture) matched no platform's load (then nothing tells which text the port's markup holds). Where two classes' captures have the same number of texts,
 * each text that differs is kept whole, and its words where both have as many words: a word is kept only if it changed
 * to the same word everywhere it was seen in a text that differs, and never stayed itself there. A text that changed
 * otherwise in different places, or stayed itself in some, is kept with the text before it, after it, or both, under the
 * same rule; so is such a word, with the words beside it in its text.
 */
export function platformText(capture: PlatformCapture, host: readonly string[]): PlatformText | undefined {
	// What each pinned platform saw: its own load, and the states recorded for the platform standing for its load's class.
	const loads = new Map(capture.pinned.map((p) => [p.platform, p.texts]));
	const standsFor = (platform: string) => capture.states.find((s) => s.platform === platform) ?? capture.states.find((s) => JSON.stringify(loads.get(s.platform)) === JSON.stringify(loads.get(platform)));
	// The load, then the states every platform standing for a class reached, by name: one whose steps failed under a platform
	// is compared nowhere, so it cannot split a class.
	const names = (capture.states[0]?.states ?? []).map((x) => x.name).filter((n) => capture.states.every((s) => s.states.some((x) => x.name === n)));
	const seen = (platform: string): (readonly string[])[] => [loads.get(platform) ?? [], ...names.map((n) => standsFor(platform)?.states.find((x) => x.name === n)?.texts ?? [])];
	const groups = new Map<string, string[]>();
	for (const p of capture.pinned) {
		const key = JSON.stringify(seen(p.platform));
		groups.set(key, [...(groups.get(key) ?? []), p.platform]);
	}
	if (groups.size < 2) return undefined;
	// The class the port's markup is written in: the one whose load is the page convert writes from (its own capture).
	const like = capture.pinned.find((p) => JSON.stringify(p.texts) === JSON.stringify(host));
	if (!like) return undefined;
	const hostKey = JSON.stringify(seen(like.platform));
	const ordered = [...groups].sort(([a], [b]) => (a === hostKey ? -1 : b === hostKey ? 1 : 0));
	const captures = ordered.map(([key]) => JSON.parse(key) as string[][]);
	// What each class writes a text or a word as, read beside nothing, the one before it, after it or both, keyed by
	// JSON [whole, side, before, it, after]; and the keys seen to stay themselves or change otherwise.
	const changed = new Map<string, string[]>();
	const kept = new Set<string>();
	const note = (whole: boolean, seq: readonly string[], i: number, k: number, to: string) => {
		const from = seq[i]!;
		for (const [side, [b, a]] of SIDES.entries()) {
			const key = JSON.stringify([whole, side, b ? (seq[i - 1] ?? '') : '', from, a ? (seq[i + 1] ?? '') : '']);
			if (from === to) {
				kept.add(key);
				continue;
			}
			const row = changed.get(key) ?? captures.map(() => from);
			if (row[k] !== from && row[k] !== to) kept.add(key);
			row[k] = to;
			changed.set(key, row);
		}
	};
	const base = captures[0]!;
	for (const [k, other] of captures.entries()) {
		if (k === 0) continue;
		for (const [c, texts] of base.entries()) {
			const theirs = other[c];
			if (!theirs || !texts.length) continue;
			for (const [i, j] of aligned(texts, theirs)) {
				note(true, texts, i, k, theirs[j]!);
				if (texts[i] === theirs[j]) continue;
				const a = (texts[i]!.match(WORDS) ?? []).filter(isWord);
				const b = (theirs[j]!.match(WORDS) ?? []).filter(isWord);
				const sameShape = (texts[i]!.match(WORDS) ?? []).length === (theirs[j]!.match(WORDS) ?? []).length;
				if (!sameShape || a.length !== b.length) continue;
				for (let w = 0; w < a.length; w++) note(false, a, w, k, b[w]!);
			}
		}
	}
	const learned = [...changed].filter(([key]) => !kept.has(key)).map(([key, row]) => {
		const [whole, side, before, , after] = JSON.parse(key) as [boolean, number, string, string, string];
		return { whole, side, before, after, row };
	});
	const alone = (whole: boolean) => learned.filter((l) => l.whole === whole && l.side === 0).map((l) => l.row);
	const exact = alone(true);
	const words = alone(false);
	if (!exact.length && !learned.some((l) => l.whole)) return undefined;
	// Beside others only what is not learned alone: where it is, its neighbours say nothing more.
	const known = (whole: boolean) => new Set(alone(whole).map((row) => row[0]!));
	const knownWhole = known(true);
	const knownWord = known(false);
	const around: Around[] = learned
		.filter((l) => l.side > 0 && !(l.whole ? knownWhole : knownWord).has(l.row[0]!))
		.sort((x, y) => x.side - y.side)
		.map((l) => ({ whole: l.whole, ...(SIDES[l.side]![0] ? { before: l.before } : {}), ...(SIDES[l.side]![1] ? { after: l.after } : {}), row: l.row }));
	const sorted = (rows: Iterable<readonly string[]>) => [...rows].sort((x, y) => (x[0]! < y[0]! ? -1 : x[0]! > y[0]! ? 1 : 0));
	return { classes: ordered.map(([, platforms]) => platforms), exact: sorted(exact), words: sorted(words), around };
}

// The longest a capture's texts may be for the two to be aligned by their longest common run (a table of both lengths).
const ALIGN_CELLS = 16_000_000;

/**
 * Which text of one capture stands for which of another's: equal texts matched along their longest common subsequence, and
 * between two matches, a stretch of the same length on both sides paired in order (a help dialog that lists one more key
 * for a shortcut on one platform still pairs every other shortcut's keys). Captures of the same length pair in order.
 */
export function aligned(a: readonly string[], b: readonly string[]): [number, number][] {
	if (a.length === b.length) return a.map((_, i) => [i, i]);
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let end = 0;
	while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
	const n = a.length - start - end;
	const m = b.length - start - end;
	const pairs: [number, number][] = [];
	for (let i = 0; i < start; i++) pairs.push([i, i]);
	if ((n + 1) * (m + 1) <= ALIGN_CELLS) {
		// lcs[i][j]: the longest common run of a's and b's middles from i and j on.
		const lcs = new Int32Array((n + 1) * (m + 1));
		for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i * (m + 1) + j] = a[start + i] === b[start + j] ? lcs[(i + 1) * (m + 1) + j + 1]! + 1 : Math.max(lcs[(i + 1) * (m + 1) + j]!, lcs[i * (m + 1) + j + 1]!);
		let i = 0;
		let j = 0;
		let gapI = 0;
		let gapJ = 0;
		const closeGap = () => {
			if (i - gapI === j - gapJ) for (let g = 0; g < i - gapI; g++) pairs.push([start + gapI + g, start + gapJ + g]);
		};
		while (i < n && j < m) {
			if (a[start + i] === b[start + j]) {
				closeGap();
				pairs.push([start + i, start + j]);
				i++;
				j++;
				gapI = i;
				gapJ = j;
			} else if (lcs[(i + 1) * (m + 1) + j]! >= lcs[i * (m + 1) + j + 1]!) i++;
			else j++;
		}
		i = n;
		j = m;
		closeGap();
	}
	for (let e = end; e > 0; e--) pairs.push([a.length - e, b.length - e]);
	return pairs;
}

/** The texts beside a text where it stands in its document: the one before it and the one after it (platformTexts' order). */
export interface Beside {
	readonly before?: string;
	readonly after?: string;
}

/** The row of `it` read beside `before` and `after`: the narrowest side that was learned. */
function aroundRow(known: PlatformText, whole: boolean, it: string, before: string, after: string): readonly string[] | undefined {
	for (const [b, a] of SIDES.slice(1)) {
		const found = known.around.find((x) => x.whole === whole && x.row[0] === it && (x.before !== undefined) === b && (x.after !== undefined) === a && (!b || x.before === before) && (!a || x.after === after));
		if (found) return found.row;
	}
	return undefined;
}

/**
 * A text as each class writes it, or undefined when the platforms write it alike: the text seen whole (alone, else beside
 * the texts it stands between, `beside`), else its words (alone, else beside the words around them in the text).
 */
export function textByClass(text: string, known: PlatformText, beside: Beside = {}): string[] | undefined {
	const whole = known.exact.find((row) => row[0] === text) ?? aroundRow(known, true, text, beside.before ?? '', beside.after ?? '');
	if (whole) return [...whole];
	const parts = text.match(WORDS) ?? [];
	const row = new Map(known.words.map((w) => [w[0]!, w]));
	const words = parts.filter(isWord);
	let w = -1;
	const rows = parts.map((p) => {
		if (!isWord(p)) return undefined;
		w++;
		return row.get(p) ?? aroundRow(known, false, p, words[w - 1] ?? '', words[w + 1] ?? '');
	});
	if (!rows.some(Boolean)) return undefined;
	return known.classes.map((_, k) => parts.map((p, i) => rows[i]?.[k] ?? p).join(''));
}

// Elements whose subtree platformTexts reads nothing of.
const UNREAD = new Set(['script', 'style', 'template']);
const normal = (t: string) => t.replace(/\s+/g, ' ').trim();

/**
 * The texts beside a text node, in platformTexts' order (each text node, and each element's text-bearing attributes before
 * its children), as far as its tree reaches: what the capture read beside the same text on the original.
 */
export function besideOf(node: Node): Beside {
	const textsOf = (el: Element) => (UNREAD.has(el.tagName) ? [] : el.attrs.filter((a) => PLATFORM_TEXT_ATTRIBUTES.has(a.name) && a.value.trim()).map((a) => a.value));
	// The last text of a subtree, and its first.
	const last = (n: Node): string | undefined => {
		if (isText(n)) return normal(n.value) || undefined;
		if (!isElement(n) || UNREAD.has(n.tagName)) return undefined;
		const kids = childrenOf(n);
		for (let i = kids.length - 1; i >= 0; i--) {
			const t = last(kids[i]!);
			if (t !== undefined) return t;
		}
		return textsOf(n).at(-1);
	};
	const first = (n: Node): string | undefined => {
		if (isText(n)) return normal(n.value) || undefined;
		if (!isElement(n) || UNREAD.has(n.tagName)) return undefined;
		const own = textsOf(n);
		if (own.length) return own[0];
		for (const c of childrenOf(n)) {
			const t = first(c);
			if (t !== undefined) return t;
		}
		return undefined;
	};
	let before: string | undefined;
	let after: string | undefined;
	for (let at: Node = node; at.parentNode && before === undefined; at = at.parentNode as unknown as Node) {
		const kids = childrenOf(at.parentNode);
		for (let i = kids.indexOf(at) - 1; i >= 0 && before === undefined; i--) before = last(kids[i]!);
		if (before === undefined && isElement(at.parentNode)) before = textsOf(at.parentNode).at(-1);
	}
	for (let at: Node = node; at.parentNode && after === undefined; at = at.parentNode as unknown as Node) {
		const kids = childrenOf(at.parentNode);
		for (let i = kids.indexOf(at) + 1; i < kids.length && after === undefined; i++) after = first(kids[i]!);
	}
	return { ...(before !== undefined ? { before } : {}), ...(after !== undefined ? { after } : {}) };
}

/** The pinned platform an unknown one is taken as (platforms.ts PINNED). */
export const GENERIC_PLATFORM = 'Linux x86_64';

/** The attribute that marks a text written for one class. */
export const PLATFORM_ATTRIBUTE = 'data-mm-platform';
/** On an element: its text-bearing attributes' values by class, as JSON `[[name, [value of class 0, ...]], ...]`. */
export const PLATFORM_VALUES_ATTRIBUTE = 'data-mm-platform-values';

/**
 * Each text node of an element's subtree that holds a platform word, written once for each class: a span per class marked
 * with its class index, all but the visitor's hidden by the page's rule. Returns how many texts it wrote so.
 */
export function writePlatformText(root: Element, known: PlatformText): number {
	// Every text's variants are read before any is replaced, so each is read beside the texts the original showed.
	const found: [Node, string[]][] = [];
	const visit = (el: Element) => {
		if (SKIP.has(el.tagName)) return;
		for (const n of childrenOf(el)) {
			if (isElement(n)) visit(n);
			else if (isText(n)) {
				const variants = textByClass(n.value, known, besideOf(n));
				if (variants) found.push([n, variants]);
			}
		}
	};
	visit(root);
	for (const [n, variants] of found) {
		const markup = variants.map((t, k) => `<span ${PLATFORM_ATTRIBUTE}="${k}">${escapeText(t)}</span>`).join('');
		replaceWith(n, childrenOf(parseFragment(markup) as unknown as ParentNode));
	}
	return found.length;
}

// Elements whose text is no markup a span may stand in (a script, a title, a text field's value).
const SKIP = new Set(['script', 'style', 'template', 'textarea', 'title', 'option']);
const escapeText = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The head script that inserts, before the first paint, the rule that hides every class's text but the visitor's, and gives
 * each element carrying its attributes' values by class (data-mm-platform-values) the visitor's, as the parser inserts it and whenever the page inserts one later (a state's markup, a layer served as a file). Only a
 * value that is one of the recorded ones is replaced: a value the page writes itself (a label in the language the visitor
 * switched to) is the page's, and is left alone, so the script and the page never take turns writing it.
 */
export function platformHead(known: PlatformText): { readonly script: string; readonly css: (k: number) => string } {
	const byPlatform = Object.fromEntries(known.classes.flatMap((platforms, k) => platforms.map((p) => [p, k])));
	// A platform no class holds (FreeBSD, a new one) is taken as Linux is: a desktop that is neither Apple's nor Windows.
	const linux = known.classes.findIndex((c) => c.includes(GENERIC_PLATFORM));
	const fallback = linux >= 0 ? linux : known.classes.reduce((best, c, k) => (c.length > known.classes[best]!.length ? k : best), 0);
	// The rule that hides every class but the visitor's (class k's, `css(k)`), inserted by the script: without it (scripts off)
	// every class shows. Nothing is set on <html>: the original's <html> carries no such mark, and the page's CSS selects on
	// what <html> carries.
	const rule = (k: string) => `[${PLATFORM_ATTRIBUTE}]:not([${PLATFORM_ATTRIBUTE}="${k}"]){display:none!important}`;
	const css = (k: number) => rule(String(k));
	const [before, after] = rule('\u0000').split('\u0000') as [string, string];
	const values = JSON.stringify(PLATFORM_VALUES_ATTRIBUTE);
	const script =
		`(()=>{const c=${JSON.stringify(byPlatform)}[navigator.platform],k=c===undefined?${fallback}:c,d=document,h=d.documentElement;` +
		`const s=d.createElement('style');s.textContent=${JSON.stringify(before)}+k+${JSON.stringify(after)};d.head.appendChild(s);` +
		`const set=(e)=>{for(const[n,v]of JSON.parse(e.getAttribute(${values}))){const c=e.getAttribute(n);if(v[k]!==undefined&&c!==v[k]&&v.includes(c))e.setAttribute(n,v[k])}};` +
		`const all=(n)=>{if(n.nodeType!==1)return;if(n.hasAttribute(${values}))set(n);for(const e of n.querySelectorAll('['+${values}+']'))set(e)};` +
		`new MutationObserver((rs)=>{for(const r of rs){if(r.type==='attributes')all(r.target);else for(const n of r.addedNodes)all(n)}}).observe(h,{childList:true,subtree:true,attributes:true,attributeFilter:${JSON.stringify([...PLATFORM_TEXT_ATTRIBUTES])}})})()`;
	return { script, css };
}

/** The platform text of the convert writing now: set once the captures are read, read where text is written (tsrx.ts). */
export const platformWriting = new AsyncLocalStorage<PlatformText>();

/** A text as the markup writes it: a span per class when the platforms write it otherwise, else as it is. `node` is where it stands, read beside its neighbours. */
export function platformSpans(text: string, write: (t: string) => string, node?: Node): string | undefined {
	const known = platformWriting.getStore();
	const variants = known && textByClass(text, known, node ? besideOf(node) : {});
	return variants?.map((t, k) => `<span ${PLATFORM_ATTRIBUTE}="${k}">${write(t)}</span>`).join('');
}

/**
 * An element's text-bearing attributes the platforms write otherwise, as the value of the attribute that carries every
 * class's (the element keeps the machine convert ran on's value; the head script sets the visitor's), or undefined.
 */
export function platformValues(attrs: readonly { readonly name: string; readonly value: string }[]): string | undefined {
	const known = platformWriting.getStore();
	if (!known) return undefined;
	const rows = attrs.flatMap((a) => {
		const variants = PLATFORM_TEXT_ATTRIBUTES.has(a.name) ? textByClass(a.value, known) : undefined;
		return variants ? [[a.name, variants] as const] : [];
	});
	return rows.length ? JSON.stringify(rows) : undefined;
}

/**
 * One site's platform text from its routes': the same classes on every route (else none, and the routes are named), and
 * every text and word any of them learned, a word dropped where routes learned it otherwise.
 */
export function mergePlatformTexts(byRoute: ReadonlyMap<string, PlatformText>): { readonly text?: PlatformText; readonly disagree: readonly string[] } {
	const all = [...byRoute];
	if (!all.length) return { disagree: [] };
	const classesOf = (t: PlatformText) => JSON.stringify(t.classes.map((c) => [...c].sort()));
	const first = classesOf(all[0]![1]);
	const disagree = all.filter(([, t]) => classesOf(t) !== first).map(([route]) => route);
	if (disagree.length) return { disagree };
	const merge = (rows: (t: PlatformText) => readonly (readonly string[])[], dropClash: boolean) => {
		const out = new Map<string, readonly string[]>();
		const clash = new Set<string>();
		for (const [, t] of all) for (const r of rows(t)) {
			const had = out.get(r[0]!);
			if (had && JSON.stringify(had) !== JSON.stringify(r)) clash.add(r[0]!);
			out.set(r[0]!, r);
		}
		return [...out].filter(([w]) => !(dropClash && clash.has(w))).map(([, r]) => r).sort((x, y) => (x[0]! < y[0]! ? -1 : x[0]! > y[0]! ? 1 : 0));
	};
	// A row beside others, keyed by where it was read, so routes that learned it otherwise drop it as a word is dropped.
	const aroundKey = (a: Around) => JSON.stringify([a.whole, a.before ?? null, a.after ?? null, a.row[0]]);
	const byKey = new Map<string, Around>();
	const clash = new Set<string>();
	for (const [, t] of all) for (const a of t.around) {
		const key = aroundKey(a);
		const had = byKey.get(key);
		if (had && JSON.stringify(had.row) !== JSON.stringify(a.row)) clash.add(key);
		byKey.set(key, a);
	}
	const around = [...byKey].filter(([key]) => !clash.has(key)).map(([, a]) => a);
	return { text: { classes: all[0]![1].classes, exact: merge((t) => t.exact, false), words: merge((t) => t.words, true), around }, disagree: [] };
}

/** Whether a page's markup holds a text the platforms write otherwise, in a text node or an attribute: then the page needs the head script. */
export function holdsPlatformText(roots: readonly ParentNode[], known: PlatformText): boolean {
	const visit = (n: ParentNode): boolean =>
		childrenOf(n).some((c) => (isText(c) ? textByClass(c.value, known, besideOf(c)) !== undefined : isElement(c) && !SKIP.has(c.tagName) && (c.attrs.some((a) => PLATFORM_TEXT_ATTRIBUTES.has(a.name) && textByClass(a.value, known) !== undefined) || visit(c))));
	return roots.some(visit);
}
