import type { Page } from 'playwright';
import type { CapturedPage } from './capture.ts';
import { attr, parseDocument, walk, type Document } from './dom.ts';
import type { Reveal } from './reveal.ts';
import type { Switch, ToggleGroup, ToggleState } from './toggles.ts';

/** How long documentWords waits for the page's class and id words to stop changing. */
export const WORDS_SETTLE_MS = 3000;

/**
 * Every class and id word the document's elements hold (`<html>` and `<body>` included; a template's content is not the
 * document's), once they stopped changing: two reads two animation frames apart (so a frame's changes have painted) that
 * hold the same words, or after WORDS_SETTLE_MS. A script's animation (recharts' bars) changes classes frame by frame,
 * and read at once the words depended on how far a machine had got: two recordings of one route reached 670 words and
 * 669, `recharts-rectangle` in one where the other held `size-5` (scratch run 48678995032). The reads and the wait run in
 * the page, one call, so only the settled words come back (`performance.now` runs in real time on a frozen page).
 */
export function documentWords(page: Page): Promise<string[]> {
	return page.evaluate(async (settleMs) => {
		const read = () => {
			const words = new Set<string>();
			for (const el of document.querySelectorAll('[class], [id]')) {
				for (const c of (el.getAttribute('class') ?? '').split(/\s+/)) if (c) words.add(c);
				if (el.id) words.add(el.id);
			}
			return words;
		};
		const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((w) => b.has(w));
		const frames = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
		let last = read();
		const until = performance.now() + settleMs;
		while (performance.now() < until) {
			await frames();
			const now = read();
			if (same(now, last)) return [...now];
			last = now;
		}
		return [...last];
	}, WORDS_SETTLE_MS);
}

/** The words of `now` that `before` did not hold, sorted. */
export const newWords = (before: Iterable<string>, now: Iterable<string>): string[] => {
	const had = new Set(before);
	return [...new Set(now)].filter((w) => !had.has(w)).sort();
};

/**
 * The class and id words of every document a capture holds of the old page: each viewport's, and each under reduced motion.
 * `parse` reads a document's HTML (convert hands the parse it then prepares the page from, so each document is parsed once).
 */
export function capturedWords(capture: Pick<CapturedPage, 'settled' | 'reducedMotion'>, parse: (html: string) => Document = parseDocument): string[] {
	const words = new Set<string>();
	for (const html of new Set([...Object.values(capture.settled), ...Object.values(capture.reducedMotion ?? {})])) for (const w of htmlWords(html, parse)) words.add(w);
	return [...words].sort();
}

/** The class and id words of one document's elements, as documentWords reads them in the page. */
export function htmlWords(html: string, parse: (html: string) => Document = parseDocument): Set<string> {
	const words = new Set<string>();
	for (const el of walk(parse(html))) {
		for (const c of (attr(el, 'class') ?? '').split(/\s+/)) if (c) words.add(c);
		const id = attr(el, 'id');
		if (id) words.add(id);
	}
	return words;
}

/**
 * The words of `now` that neither `before` nor the route's settled document (capturePage's HTML, `settled`) held, sorted. A
 * word the settled document holds keeps its rules anyway (capturedWords, convert's `viewports`), so leaving it out
 * changes no page; kept, it made two recordings of one route made from nothing differ: the words of a toast a use shows
 * that a later use found still open (new after one use in one recording, held before it in the other), and chart bars
 * drawn after the read at load in one (run 48911506289).
 */
export function reachedWords(before: Iterable<string>, now: Iterable<string>, settled: string | undefined): string[] {
	const fresh = newWords(before, now);
	// Most uses reach no new word: the settled document is parsed only for one that did.
	if (!fresh.length || settled === undefined) return fresh;
	const held = settledWords(settled);
	return fresh.filter((w) => !held.has(w));
}

// The settled documents' words, by document: a route's reveal passes and toggles read the same few documents, and parsed
// for each pass they were 242 parses more on the convert budget's fixture (438 against 196, 125 s against 93: run
// 48922662143). The last few are kept: the recorders of one route run together.
const settledCache = new Map<string, ReadonlySet<string>>();
const SETTLED_KEPT = 16;

/** The class and id words of a route's settled document (htmlWords), parsed once while its route's recorders run. */
export function settledWords(html: string): ReadonlySet<string> {
	const had = settledCache.get(html);
	if (had) return had;
	const words = htmlWords(html);
	settledCache.set(html, words);
	if (settledCache.size > SETTLED_KEPT) settledCache.delete(settledCache.keys().next().value!);
	return words;
}

const stateTexts = (s: ToggleState | undefined): string[] => (s ? [...Object.values(s.attrs), s.inner] : []);

/**
 * What the old page showed beyond the document its page is written from, as texts whose class and id words the
 * stylesheet cut keeps rules for: what each control revealed and the attributes it set, each state of its toggles and
 * switches, and `reached`, words the document held after a use that its load did not or at another viewport
 * (capturedWords).
 */
export function reachedTexts(facts: { readonly reveals?: readonly Reveal[]; readonly toggles?: readonly ToggleGroup[]; readonly switches?: readonly Switch[]; readonly reached?: readonly string[] }): string[] {
	return [
		...(facts.reveals ?? []).flatMap((r) => [...r.added.flatMap((a) => [a.html, ...(a.label ? [a.label] : [])]), ...(r.changed ?? []).flatMap((c) => (c.value === null ? [] : [c.value]))]),
		...(facts.toggles ?? []).flatMap((g) => [...g.controls.flatMap((c) => [...stateTexts(c.on), ...stateTexts(c.off), ...stateTexts(c.mixed)]), ...(g.dependents ?? []).flatMap((d) => Object.values(d.states).flatMap(stateTexts))]),
		...(facts.switches ?? []).flatMap((s) => s.changes.flatMap((c) => [c.before ?? '', c.after ?? ''])),
		...(facts.reached ?? []),
	];
}
