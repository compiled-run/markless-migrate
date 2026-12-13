import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { openPage } from '../check/browser.ts';
import { CAPTURE_MOTION, captureEnv } from './capture-env.ts';
import { finishAnimations, settle } from '../check/capture.ts';
import { loadPage, servedHtml } from '../check/infrastructure.ts';
import { VIEWPORTS, type Viewport } from '../check/types.ts';
import { MEASURE_WIDTHS, readImages, readImageWidths, type ImageFacts } from './images.ts';
import { fontPreloadsInFirstScreen, LATE_CANDIDATE, lateFontsInFirstScreen, markLateFontCandidates, watchScriptFonts, type ScriptFace } from './fonts.ts';
import { instancePropMarks, instanceSpecs, legacyInstanceProps, markInstanceProps } from './instance-props.ts';
import { marksOf, missingMarks, type Mark, type Marked } from './marks.ts';
import { restoreScrollState, watchScrollState } from './scroll-state.ts';
import { scriptsStill, trackSettling } from './settle.ts';
import { writeRecording } from './recording-file.ts';

/** One route of the old site as a visitor's browser holds it once the page has settled, beside what its server sent. */
export interface CapturedPage {
	readonly route: string;
	readonly status: number;
	/** The HTML the old server answered with, before any script ran. */
	readonly server: string;
	/** The document after load, under the checker's frozen clock, seed and environment with motion allowed, per viewport name: what the port is written from. */
	readonly settled: Readonly<Record<string, string>>;
	/** The motion preference `settled` was taken under. */
	readonly motion?: typeof CAPTURE_MOTION;
	/** The same document for a visitor who asks for reduced motion, per viewport name, when the page's scripts asked for that preference (a page that never asks shows them the same document): recorded beside `settled`, never written into the port. */
	readonly reducedMotion?: Readonly<Record<string, string>>;
	/** Where each image was drawn, per viewport name; absent from a capture taken before it was recorded. */
	readonly images?: Readonly<Record<string, ImageFacts>>;
	/** The web fonts (by the id their blocks carry in the desktop document) whose text no first screen shows, with the face each one is. */
	readonly lateFonts?: readonly { readonly id: string; readonly key: string; readonly urls?: readonly string[]; readonly face?: { readonly family: string; readonly src: string; readonly descriptors: Readonly<Record<string, string>> } }[];
	/** The web fonts a first screen draws that the page does not preload and that do not swap: the file each was fetched from. */
	readonly firstScreenFonts?: readonly string[];
	/** The same for the `font-display: swap` faces. */
	readonly swapFirstScreenFonts?: readonly string[];
	/** The faces the page's script adds that a first screen draws: the port declares them in its stylesheet. */
	readonly scriptFonts?: readonly ScriptFace[];
	/** The font files the page preloads that no first screen draws. */
	readonly offscreenFontPreloads?: readonly string[];
	/** The font files the page preloads that a first screen draws, every face naming which is `font-display: swap`. */
	readonly swapFontPreloads?: readonly string[];
	/** The version of each mark written on the documents (pageMarks): a capture lacking one that applies to it is taken again. */
	readonly marks?: Marked;
	/** Before marks: COMMAND_EMPTY when the commands' empty states were kept. */
	readonly commandEmpty?: number;
	/** Before marks: 1 when each instance's props were written on its elements (instance-props.ts). */
	readonly instanceProps?: number;
	/** FONT_FACTS when the page's web fonts were read (fonts.ts); a capture without them is taken again. */
	readonly fonts?: number;
	/** SCRIPTS_STILL when `settled` was read once the page's scripts stopped drawing; a capture without it is taken again. */
	readonly scripts?: number;
	/** The viewports whose page was still drawing when the wait for its scripts ran out: `settled` is read mid-frame there. */
	readonly stillCapped?: readonly string[];
}

/** The version of the font facts a capture records: lateFonts, the first-screen fonts, scriptFonts, offscreenFontPreloads and swapFontPreloads. */
export const FONT_FACTS = 5;

/**
 * The settled document is read once the page's scripts stop drawing, at most this long after it settled: recharts draws
 * a line or pie for 1.5 s after it mounts (a pie 0.4 s later) and adds its labels at the end. Measured on ui.shadcn.com:
 * chart pages went still 0.7 to 1.3 s after settling, a carousel 1.6 s, the home page, a docs page, /blocks and
 * /examples/dashboard within 3 ms.
 */
export const SCRIPTS_STILL_CAP_MS = 3000;
export const SCRIPTS_STILL = 2;

const key = (route: string) => createHash('sha256').update(route).digest('hex').slice(0, 16);

/** Captures (and reveals) taken before commands' empty states were kept are taken again where they hold a cmdk input. */
export const COMMAND_EMPTY = 1;
export const commandEmptyMark: Mark = { id: 'command-empty', version: COMMAND_EMPTY, applies: (html) => html.includes('cmdk-input') };

/** The marks a page's settled documents are written with. */
export const pageMarks = (): Mark[] => [commandEmptyMark, ...instancePropMarks()];

/** The marks a capture was written with, from its own record or, before marks, the version fields it had then. */
export const markedOf = (capture: { readonly marks?: Marked; readonly commandEmpty?: number; readonly instanceProps?: number }, also: Marked = {}): Marked => capture.marks ?? { ...also, ...(capture.commandEmpty !== undefined ? { [commandEmptyMark.id]: capture.commandEmpty } : {}), ...legacyInstanceProps(capture.instanceProps) };

/**
 * cmdk renders [cmdk-empty] only while a search leaves nothing: each command (in `added` content only, when given) is
 * searched for text no item holds, its empty state kept, the search cleared, and the empty state put back, hidden, where
 * cmdk rendered it, so the port can show it.
 */
export async function keepCommandEmpty(page: Page, added?: string): Promise<void> {
	await page
		.evaluate(async (added) => {
			const frame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)));
			const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
			const type = (input: HTMLInputElement, text: string) => {
				setValue.call(input, text);
				input.dispatchEvent(new Event('input', { bubbles: true }));
			};
			const scopes = added ? ((window as unknown as Record<string, { node: Element }[] | undefined>)[added] ?? []).map((a) => a.node) : [document.body];
			for (const root of scopes.flatMap((s) => [...s.querySelectorAll('[cmdk-root]')])) {
				const input = root.querySelector<HTMLInputElement>('input[cmdk-input]');
				if (!root.isConnected || root.querySelector('[cmdk-empty]') || !input || input.value) continue;
				type(input, '\uE000\uE001');
				let empty: Element | null = null;
				for (let i = 0; i < 10 && !(empty = root.querySelector('[cmdk-empty]')); i++) await frame();
				const parent = empty?.parentElement;
				const next = empty?.nextElementSibling;
				const kept = empty?.cloneNode(true) as HTMLElement | undefined;
				type(input, '');
				for (let i = 0; i < 10 && root.querySelector('[cmdk-empty]'); i++) await frame();
				await frame();
				if (!kept || !parent?.isConnected || root.querySelector('[cmdk-empty]')) continue;
				kept.hidden = true;
				parent.insertBefore(kept, next?.parentElement === parent ? next : parent.firstElementChild);
			}
		}, added)
		.catch(() => {});
}

/**
 * Loads a route the way `check` loads it (the same frozen environment, the same settling) and keeps the document the
 * old page ends up showing. What a server sends is often not what a visitor sees: a skeleton the client replaces, a
 * streamed boundary swapped in by an inline script. Cached by route under `dir`.
 */
export async function capturePage(browser: Browser, origin: string, route: string, dir: string, viewports: readonly Viewport[] = VIEWPORTS): Promise<CapturedPage> {
	const file = join(dir, `${key(route)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as CapturedPage, () => undefined);
	const marks = pageMarks();
	if (cached && cached.route === route && cached.motion === CAPTURE_MOTION && !missingMarks(Object.values(cached.settled), markedOf(cached), marks).length && cached.fonts === FONT_FACTS && cached.scripts === SCRIPTS_STILL) return cached;
	let server = '';
	let status = 0;
	const settled: Record<string, string> = {};
	const reducedMotion: Record<string, string> = {};
	const images: Record<string, ImageFacts> = {};
	let lateFonts: NonNullable<CapturedPage['lateFonts']>[number][] = [];
	let firstScreenFonts: string[] = [];
	let swapFirstScreenFonts: string[] = [];
	let scriptFonts: ScriptFace[] = [];
	let offscreenFontPreloads: string[] = [];
	let swapFontPreloads: string[] = [];
	const stillCapped: string[] = [];
	for (const viewport of viewports) {
		const env = captureEnv(origin);
		const { context, page } = await openPage(browser, env, viewport);
		await context.addInitScript(watchMotionQuery);
		await context.addInitScript(watchScriptFonts);
		await trackSettling(context);
		let asked = true;
		try {
			const response = await loadPage(page, new URL(route, origin).href);
			if (!server) {
				server = await servedHtml(page, response);
				status = response?.status() ?? 0;
			}
			await page.evaluate(watchScrollState).catch(() => {});
			await settle(page);
			await page.evaluate(restoreScrollState).catch(() => 0);
			await finishAnimations(page);
			if ((await scriptsStill(page, SCRIPTS_STILL_CAP_MS)) === undefined) stillCapped.push(viewport.name);
			await keepCommandEmpty(page);
			const faces = viewport === viewports[0] ? await page.evaluate(markLateFontCandidates, LATE_CANDIDATE).catch(() => []) : [];
			await page.evaluate(markInstanceProps, { specs: instanceSpecs(), added: false }).catch(() => {});
			settled[viewport.name] = await page.evaluate(canonicalDocument);
			asked = await page.evaluate(() => Boolean((window as unknown as { __mmAsksMotion?: boolean }).__mmAsksMotion)).catch(() => true);
			images[viewport.name] = await page.evaluate(readImages);
			if (viewport === viewports[0]) {
				// A phone's first screen, by the same page at a phone's width: a face either first screen draws is not late.
				const phone = viewports.find((v) => v.isMobile);
				let shownOnPhone: string[] = [];
				const preloads = await page.evaluate(fontPreloadsInFirstScreen).catch(() => ({ preloaded: [], drawn: [], swap: [] }));
				const drawn = new Set(preloads.drawn);
				if (phone && (faces.length || preloads.preloaded.length)) {
					await page.setViewportSize({ width: phone.width, height: phone.height });
					if (faces.length) shownOnPhone = await page.evaluate(lateFontsInFirstScreen, LATE_CANDIDATE);
					if (preloads.preloaded.length) for (const u of (await page.evaluate(fontPreloadsInFirstScreen).catch(() => preloads)).drawn) drawn.add(u);
				}
				offscreenFontPreloads = preloads.preloaded.filter((u) => !drawn.has(u));
				swapFontPreloads = preloads.swap.filter((u) => drawn.has(u));
				// A face the page's script adds is added by the port's script too: only those a first screen draws are declared ahead of it.
				lateFonts = faces.filter((f) => !f.script && !f.firstScreen && !shownOnPhone.includes(f.id)).map((f) => ({ id: f.id, key: f.key, urls: f.urls, face: f.face }));
				scriptFonts = faces.filter((f) => f.script && (f.firstScreen || shownOnPhone.includes(f.id))).map((f) => f.face);
				const first = faces.filter((f) => !f.preloaded && (f.firstScreen || shownOnPhone.includes(f.id)));
				firstScreenFonts = first.filter((f) => f.face.descriptors.display !== 'swap').map((f) => f.url);
				swapFirstScreenFonts = first.filter((f) => f.face.descriptors.display === 'swap').map((f) => f.url);
				images[viewport.name] = await withWidths(page, images[viewport.name]!, viewport);
			}
		} finally {
			await context.close().catch(() => {});
		}
		if (asked) reducedMotion[viewport.name] = await reducedDocument(browser, origin, route, viewport);
	}
	const captured: CapturedPage = { route, status, server, settled, motion: CAPTURE_MOTION, ...(Object.keys(reducedMotion).length ? { reducedMotion } : {}), images, marks: marksOf(marks), fonts: FONT_FACTS, scripts: SCRIPTS_STILL, ...(stillCapped.length ? { stillCapped } : {}), ...(lateFonts.length ? { lateFonts } : {}), ...(firstScreenFonts.length ? { firstScreenFonts } : {}), ...(swapFirstScreenFonts.length ? { swapFirstScreenFonts } : {}), ...(scriptFonts.length ? { scriptFonts } : {}), ...(offscreenFontPreloads.length ? { offscreenFontPreloads } : {}), ...(swapFontPreloads.length ? { swapFontPreloads } : {}) };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(captured));
	return captured;
}

// Runs before the page's own scripts: notes whether any of them asks for the visitor's motion preference.
function watchMotionQuery(): void {
	const w = window as unknown as { __mmAsksMotion?: boolean };
	const ask = window.matchMedia.bind(window);
	window.matchMedia = (query: string) => {
		if (query.includes('prefers-reduced-motion')) w.__mmAsksMotion = true;
		return ask(query);
	};
}

/**
 * The document as recorded (run in the page): its markup, with the scripts and resource hints of its head in the order of
 * their addresses, each in a place one of them held. A framework adds those as its code loads, in an order that follows
 * which request answered first: two recordings of one page listed its chunks in another order (13 of the routes of scratch
 * run 48678995032), which convert does not use, but which changed what the next recorders were handed and so their keys.
 * Stylesheets keep their order (it decides the cascade), and so does everything else.
 *
 * Comments are left out. They draw nothing and convert drops them, but a framework's own (React's Suspense boundary
 * markers) land on either side of an element the client drew again, by which part hydrated first: two recordings of / from
 * nothing put one before the header's v0 link and the other after it (record-twice, run 48938512625), which changed what
 * the reveals recorder was handed and so its key.
 */
export function canonicalDocument(): string {
	// Read from a copy in a document of its own, where no custom element is constructed and the live page is left as it was.
	const inert = document.implementation.createHTMLDocument('');
	const root = inert.importNode(document.documentElement, true);
	const walker = inert.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
	const comments: Node[] = [];
	while (walker.nextNode()) comments.push(walker.currentNode);
	for (const c of comments) c.parentNode?.removeChild(c);
	// The recorders' own marks (data-mm-*) come after the page's attributes, in the order they were put: a mark lands
	// wherever the element's attributes stood when the recorder wrote it, and a script that gave the element its first
	// style just before or just after that put the mark on either side of it (recharts' measuring span on
	// /examples/dashboard, the reuse audit of run 49036467520), which changed what every later recorder was handed.
	for (const el of [root, ...root.querySelectorAll('*')]) {
		const attrs = [...el.attributes];
		const own = attrs.filter((a) => a.name.startsWith('data-mm-'));
		if (!own.length || attrs.slice(attrs.length - own.length).every((a, i) => a === own[i])) continue;
		const kept = own.map((a) => [a.name, a.value] as const);
		for (const [name] of kept) el.removeAttribute(name);
		for (const [name, value] of kept) el.setAttribute(name, value);
	}
	const copy = [...root.children].find((el) => el.localName === 'head');
	if (!copy) return `<!DOCTYPE html>${root.outerHTML}`;
	const loads = (el: Element) => (el.localName === 'script' && el.hasAttribute('src')) || (el.localName === 'link' && ['preload', 'modulepreload', 'prefetch', 'preconnect', 'dns-prefetch'].some((rel) => (el as HTMLLinkElement).relList.contains(rel)));
	const address = (el: Element) => `${el.localName} ${el.getAttribute('src') ?? el.getAttribute('href') ?? ''} ${el.getAttribute('rel') ?? ''} ${el.getAttribute('as') ?? ''}`;
	const kids = [...copy.children];
	const slots = kids.map((el, i) => (loads(el) ? i : -1)).filter((i) => i >= 0);
	const sorted = slots.map((i) => kids[i]!).sort((a, b) => (address(a) < address(b) ? -1 : address(a) > address(b) ? 1 : 0));
	const marks = slots.map((i) => {
		const mark = inert.createComment('');
		kids[i]!.replaceWith(mark);
		return mark;
	});
	marks.forEach((mark, k) => mark.replaceWith(sorted[k]!));
	return `<!DOCTYPE html>${root.outerHTML}`;
}

// The same settled document for a visitor who asks for reduced motion: kept beside the capture, so what differs for them is on record without the port being written from it.
async function reducedDocument(browser: Browser, origin: string, route: string, viewport: Viewport): Promise<string> {
	const { context, page } = await openPage(browser, captureEnv(origin, { reducedMotion: 'reduce' }), viewport);
	try {
		await loadPage(page, new URL(route, origin).href);
		await settle(page);
		await finishAnimations(page);
		return await page.evaluate(canonicalDocument);
	} finally {
		await context.close().catch(() => {});
	}
}

// The page resized to each measuring width, after its document was kept: what its images' boxes do between the captured viewports.
async function withWidths(page: Page, facts: ImageFacts, viewport: Viewport): Promise<ImageFacts> {
	const at: Record<string, number>[] = facts.images.map(() => ({}));
	for (const width of MEASURE_WIDTHS) {
		await page.setViewportSize({ width, height: viewport.height });
		const widths = await page.evaluate(readImageWidths);
		if (widths.length !== facts.images.length) return facts;
		widths.forEach((w, i) => (at[i]![String(width)] = w));
	}
	await page.setViewportSize({ width: viewport.width, height: viewport.height });
	return { ...facts, images: facts.images.map((img, i) => ({ ...img, widths: at[i]! })) };
}

/** A captured route held by its status; the documents (a few MB each) are read from the cache when needed. */
export interface CapturedRef {
	readonly route: string;
	readonly status: number;
	load(): Promise<CapturedPage>;
}

/** Captures every route, `concurrency` at a time, reporting progress through `log`. */
export async function captureAll(browser: Browser, origin: string, routes: readonly string[], dir: string, options: { concurrency?: number; log?: (line: string) => void } = {}): Promise<CapturedRef[]> {
	const out: CapturedRef[] = new Array(routes.length);
	let next = 0;
	let done = 0;
	const worker = async () => {
		while (next < routes.length) {
			const index = next++;
			const route = routes[index]!;
			const { status } = await capturePage(browser, origin, route, dir);
			out[index] = { route, status, load: () => capturePage(browser, origin, route, dir) };
			done++;
			options.log?.(`captured ${done}/${routes.length} ${route}`);
		}
	};
	await Promise.all(Array.from({ length: Math.max(1, options.concurrency ?? 4) }, worker));
	return out;
}
