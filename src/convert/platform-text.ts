// The port's text written for each class of platform the original writes differently (platforms.ts records what it learns
// from): a span per class for text, every class's value for a text-bearing attribute, and the head script that picks the
// visitor's class before the first paint.
import { AsyncLocalStorage } from 'node:async_hooks';
import { parseFragment } from 'parse5';
import { childrenOf, isElement, isText, replaceWith, type Element, type ParentNode } from './dom.ts';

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
}

/** The attributes whose value is text a person reads or hears: written by platform as text nodes are. */
export const PLATFORM_TEXT_ATTRIBUTES: ReadonlySet<string> = new Set(['title', 'aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'placeholder', 'alt', 'label']);

const WORDS = /[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu;
const isWord = (w: string) => /[\p{L}\p{N}]/u.test(w);

/**
 * What a capture says about the page's platform text. The platforms whose texts (the page as loaded, then each declared
 * state) are alike form a class; undefined when there is one class, or when the page convert writes from (`host`, the texts
 * of its own capture) matched no platform's load (then nothing tells which text the port's markup holds). Where two classes' captures have the same number of texts,
 * each text that differs is kept whole, and its words where both have as many words: a word is kept only if it changed
 * to the same word everywhere it was seen in a text that differs, and never stayed itself there.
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
	const exact = new Map<string, string[]>();
	const changed = new Map<string, string[]>();
	const kept = new Set<string>();
	const base = captures[0]!;
	for (const [k, other] of captures.entries()) {
		if (k === 0) continue;
		for (const [c, texts] of base.entries()) {
			const theirs = other[c];
			if (!theirs || !texts.length || theirs.length !== texts.length) continue;
			for (let i = 0; i < texts.length; i++) {
				if (texts[i] === theirs[i]) continue;
				const row = exact.get(texts[i]!) ?? captures.map(() => texts[i]!);
				row[k] = theirs[i]!;
				exact.set(texts[i]!, row);
				const a = texts[i]!.match(WORDS) ?? [];
				const b = theirs[i]!.match(WORDS) ?? [];
				if (a.length !== b.length) continue;
				for (let w = 0; w < a.length; w++) {
					if (!isWord(a[w]!)) continue;
					if (a[w] === b[w]) {
						kept.add(a[w]!);
						continue;
					}
					const wrow = changed.get(a[w]!) ?? captures.map(() => a[w]!);
					if (wrow[k] !== a[w] && wrow[k] !== b[w]) kept.add(a[w]!);
					wrow[k] = b[w]!;
					changed.set(a[w]!, wrow);
				}
			}
		}
	}
	const words = [...changed].filter(([w]) => !kept.has(w)).map(([, row]) => row);
	if (!exact.size) return undefined;
	const sorted = (rows: Iterable<readonly string[]>) => [...rows].sort((x, y) => (x[0]! < y[0]! ? -1 : x[0]! > y[0]! ? 1 : 0));
	return { classes: ordered.map(([, platforms]) => platforms), exact: sorted(exact.values()), words: sorted(words) };
}

/** A text as each class writes it, or undefined when the platforms write it alike: the text seen whole, else its words. */
export function textByClass(text: string, known: PlatformText): string[] | undefined {
	const whole = known.exact.find((row) => row[0] === text);
	if (whole) return [...whole];
	const parts = text.match(WORDS) ?? [];
	const row = new Map(known.words.map((w) => [w[0]!, w]));
	if (!parts.some((p) => row.has(p))) return undefined;
	return known.classes.map((_, k) => parts.map((p) => row.get(p)?.[k] ?? p).join(''));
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
	let written = 0;
	const visit = (el: Element) => {
		if (SKIP.has(el.tagName)) return;
		for (const n of childrenOf(el)) {
			if (isElement(n)) visit(n);
			else if (isText(n)) {
				const variants = textByClass(n.value, known);
				if (!variants) continue;
				const markup = variants.map((t, k) => `<span ${PLATFORM_ATTRIBUTE}="${k}">${escapeText(t)}</span>`).join('');
				replaceWith(n, childrenOf(parseFragment(markup) as unknown as ParentNode));
				written++;
			}
		}
	};
	visit(root);
	return written;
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

/** A text as the markup writes it: a span per class when the platforms write it otherwise, else as it is. */
export function platformSpans(text: string, write: (t: string) => string): string | undefined {
	const known = platformWriting.getStore();
	const variants = known && textByClass(text, known);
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
	return { text: { classes: all[0]![1].classes, exact: merge((t) => t.exact, false), words: merge((t) => t.words, true) }, disagree: [] };
}

/** Whether a page's markup holds a text the platforms write otherwise, in a text node or an attribute: then the page needs the head script. */
export function holdsPlatformText(roots: readonly ParentNode[], known: PlatformText): boolean {
	const visit = (n: ParentNode): boolean =>
		childrenOf(n).some((c) => (isText(c) ? textByClass(c.value, known) !== undefined : isElement(c) && !SKIP.has(c.tagName) && (c.attrs.some((a) => PLATFORM_TEXT_ATTRIBUTES.has(a.name) && textByClass(a.value, known) !== undefined) || visit(c))));
	return roots.some(visit);
}
