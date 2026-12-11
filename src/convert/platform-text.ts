// The port's text written for each class of platform the original writes differently (platforms.ts records what it learns
// from): a span per class, and the head script that picks the visitor's class before the first paint.
import { AsyncLocalStorage } from 'node:async_hooks';
import { parseFragment } from 'parse5';
import { childrenOf, isElement, isText, replaceWith, type Element, type ParentNode } from './dom.ts';
import type { PlatformCapture } from './platforms.ts';

/** The platforms that saw the same text, and the words each class writes where the classes differ. */
export interface PlatformText {
	/** Each class: the pinned platforms that saw its text. The first class is the one the host's load matched. */
	readonly classes: readonly (readonly string[])[];
	/** A word as each class writes it, by class index (["Cmd", "Ctrl"]); only words that differ between classes. */
	readonly words: readonly (readonly string[])[];
}

const WORDS = /[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu;

/**
 * What a capture says about the page's platform text: undefined when every platform saw the same text, or when the host's
 * load matched none of them (then nothing tells which text the port's markup holds). Words are learned only where two
 * classes' text nodes have the same number of words and differ in some of them, the rest alike.
 */
export function platformText(capture: PlatformCapture): PlatformText | undefined {
	const groups = new Map<string, string[]>();
	for (const p of capture.pinned) {
		const key = JSON.stringify(p.texts);
		groups.set(key, [...(groups.get(key) ?? []), p.platform]);
	}
	if (groups.size < 2) return undefined;
	const hostKey = JSON.stringify(capture.host);
	if (!groups.has(hostKey)) return undefined;
	const ordered = [...groups].sort(([a], [b]) => (a === hostKey ? -1 : b === hostKey ? 1 : 0));
	const texts = ordered.map(([key]) => JSON.parse(key) as string[]);
	const words = new Map<string, string[]>();
	const base = texts[0]!;
	for (const [k, other] of texts.entries()) {
		if (k === 0 || other.length !== base.length) continue;
		for (let i = 0; i < base.length; i++) {
			if (base[i] === other[i]) continue;
			const a = base[i]!.match(WORDS) ?? [];
			const b = other[i]!.match(WORDS) ?? [];
			if (a.length !== b.length) continue;
			for (let w = 0; w < a.length; w++) {
				if (a[w] === b[w] || !/[\p{L}\p{N}]/u.test(a[w]!)) continue;
				const row = words.get(a[w]!) ?? texts.map(() => a[w]!);
				row[k] = b[w]!;
				words.set(a[w]!, row);
			}
		}
	}
	if (!words.size) return undefined;
	return { classes: ordered.map(([, platforms]) => platforms), words: [...words.values()].sort((x, y) => (x[0]! < y[0]! ? -1 : 1)) };
}

/** A text as each class writes it, or undefined when it holds none of the host class's platform words. */
export function textByClass(text: string, known: PlatformText): string[] | undefined {
	const parts = text.match(WORDS) ?? [];
	const row = new Map(known.words.map((w) => [w[0]!, w]));
	if (!parts.some((p) => row.has(p))) return undefined;
	return known.classes.map((_, k) => parts.map((p) => row.get(p)?.[k] ?? p).join(''));
}

/** The pinned platform an unknown one is taken as (platforms.ts PINNED). */
export const GENERIC_PLATFORM = 'Linux x86_64';

/** The attribute that marks a text written for one class, and the one the head script sets on <html>. */
export const PLATFORM_ATTRIBUTE = 'data-mm-platform';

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
 * The head script that marks <html> with the visitor's class before the first paint, and the rule that hides the other
 * classes' text. A platform no class holds takes the class most platforms share.
 */
export function platformHead(known: PlatformText): { readonly script: string; readonly css: string } {
	const byPlatform = Object.fromEntries(known.classes.flatMap((platforms, k) => platforms.map((p) => [p, k])));
	// A platform no class holds (FreeBSD, a new one) is taken as Linux is: a desktop that is neither Apple's nor Windows.
	const linux = known.classes.findIndex((c) => c.includes(GENERIC_PLATFORM));
	const fallback = linux >= 0 ? linux : known.classes.reduce((best, c, k) => (c.length > known.classes[best]!.length ? k : best), 0);
	// The rule that hides every class but the visitor's; without the script (scripts off) every class shows.
	const css = [...known.classes.map((_, k) => `html[${PLATFORM_ATTRIBUTE}="${k}"] [${PLATFORM_ATTRIBUTE}]:not([${PLATFORM_ATTRIBUTE}="${k}"])`)].join(',') + '{display:none!important}';
	const script = `(()=>{const c=${JSON.stringify(byPlatform)}[navigator.platform];document.documentElement.setAttribute(${JSON.stringify(PLATFORM_ATTRIBUTE)},String(c===undefined?${fallback}:c));const s=document.createElement('style');s.textContent=${JSON.stringify(css)};document.head.appendChild(s)})()`;
	return { script, css };
}

/** The platform text of the convert writing now: set once the captures are read, read where text is written (tsrx.ts). */
export const platformWriting = new AsyncLocalStorage<PlatformText>();

/** A text as the markup writes it: a span per class when it holds a platform word of the convert writing now, else as it is. */
export function platformSpans(text: string, write: (t: string) => string): string | undefined {
	const known = platformWriting.getStore();
	const variants = known && textByClass(text, known);
	return variants?.map((t, k) => `<span ${PLATFORM_ATTRIBUTE}="${k}">${write(t)}</span>`).join('');
}

/**
 * One site's platform text from its routes': the same classes on every route (else none, and the routes are named), and
 * every word any of them learned.
 */
export function mergePlatformTexts(byRoute: ReadonlyMap<string, PlatformText>): { readonly text?: PlatformText; readonly disagree: readonly string[] } {
	const all = [...byRoute];
	if (!all.length) return { disagree: [] };
	const classesOf = (t: PlatformText) => JSON.stringify(t.classes.map((c) => [...c].sort()));
	const first = classesOf(all[0]![1]);
	const disagree = all.filter(([, t]) => classesOf(t) !== first).map(([route]) => route);
	if (disagree.length) return { disagree };
	const words = new Map<string, readonly string[]>();
	for (const [, t] of all) for (const w of t.words) words.set(w[0]!, w);
	return { text: { classes: all[0]![1].classes, words: [...words.values()].sort((x, y) => (x[0]! < y[0]! ? -1 : 1)) }, disagree: [] };
}

/** Whether a page's markup holds a text the convert writing now writes by platform: then the page needs the head script. */
export function holdsPlatformText(roots: readonly ParentNode[], known: PlatformText): boolean {
	const visit = (n: ParentNode): boolean => childrenOf(n).some((c) => (isText(c) ? textByClass(c.value, known) !== undefined : isElement(c) && !SKIP.has(c.tagName) && visit(c)));
	return roots.some(visit);
}
