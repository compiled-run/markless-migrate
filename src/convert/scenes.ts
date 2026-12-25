import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { openPage } from '../check/browser.ts';
import { captureEnv } from './capture-env.ts';
import { loadPage } from '../check/infrastructure.ts';
import { VIEWPORTS } from '../check/types.ts';
import { trackSettle } from './settle.ts';
import { writeRecording } from './recording-file.ts';

/** A node of a demo as one frame showed it: an element, or a run of adjacent text (the browser parses a run as one node). */
export type SceneNode = { readonly id: number; readonly tag: string; readonly attrs: readonly (readonly [string, string])[]; readonly kids: readonly SceneNode[] } | { readonly id: number; readonly text: string };

/** The demo as it was `t` ms after the control was used. */
export interface Frame {
	readonly t: number;
	readonly tree: SceneNode;
}

/** One use of a control, from a settled state to the next, with every frame the demo showed on the way. */
export interface Edge {
	readonly from: number;
	readonly control: string;
	readonly to: number;
	readonly frames: readonly Frame[];
}

/**
 * What a demo's own controls did on the old page (its React state: Send, Replay, Show more): the settled states its
 * controls lead to, and each use as the frames it showed. Node ids are the same node across frames and edges.
 */
export interface Scene {
	/** The demo's container (a `[data-slot="preview"]`), found again by signature and occurrence. */
	readonly sig: string;
	readonly nth: number;
	/** The settled states, as frames; the first is the demo as the page loaded. */
	readonly states: readonly SceneNode[];
	readonly edges: readonly Edge[];
	readonly skipped: readonly string[];
}

export interface SceneCapture {
	readonly route: string;
	readonly scenes: readonly Scene[];
}

export interface SceneLimits {
	readonly states: number;
	readonly depth: number;
	/** Quiet time that ends a use, and the longest a use is followed. */
	readonly settle: number;
	readonly max: number;
}

const LIMITS: SceneLimits = { states: 8, depth: 4, settle: 1200, max: 20000 };

/** What a listed text field is given at capture (filled, then Enter): the scene part shows the visitor's own text where it showed this. */
export const TYPED = 'qz typed note 7';
/** A listed text field's uses: filled with TYPED, emptied, and Enter pressed in it. */
export const FIELD_USES = ['fill', 'clear', 'enter'] as const;

// Runs in the page: installs the recorder on a demo. Every node gets an id the first time it is seen; a frame is taken
// once anything in the demo changed, at the page's still-clock time (startRecording).
function install([selector, index]: readonly [string, number]): number {
	const w = window as unknown as { __mmScene: { root: Element; ids: WeakMap<Node, number>; next: number; frames: { t: number; tree: unknown }[]; t0: number; last: number; observer?: MutationObserver; pending: boolean } };
	const root = document.querySelectorAll(selector)[index]!;
	w.__mmScene = { root, ids: new WeakMap(), next: 1, frames: [], t0: performance.now(), last: performance.now(), pending: false };
	return 0;
}

function snapshotIn(): unknown {
	const w = window as unknown as { __mmScene: { root: Element; ids: WeakMap<Node, number>; next: number } };
	const s = w.__mmScene;
	const id = (n: Node) => {
		let v = s.ids.get(n);
		if (v === undefined) s.ids.set(n, (v = s.next++));
		return v;
	};
	const value = (el: Element, a: Attr) => (a.name === 'style' && el instanceof HTMLElement ? el.style.cssText : a.value);
	const snap = (el: Element): unknown => {
		const kids: unknown[] = [];
		let run: { id: number; text: string } | undefined;
		for (const n of el.childNodes) {
			if (n.nodeType === Node.TEXT_NODE) {
				if (run) run.text += n.textContent ?? '';
				else kids.push((run = { id: id(n), text: n.textContent ?? '' }));
				continue;
			}
			// React's server render puts a comment between adjacent text; a client render does not. Neither breaks a run.
			if (n.nodeType === Node.COMMENT_NODE) continue;
			run = undefined;
			if (n instanceof Element) kids.push(snap(n));
		}
		const live: string[][] = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? [['.value', el.value]] : [];
		// Where a transcript's viewport is scrolled: the opening position of a MessageScroller mounted during a use.
		if (el.getAttribute('data-slot') === 'message-scroller-viewport') {
			const max = el.scrollHeight - el.clientHeight;
			live.push(['.scroll', max <= 1 || Math.abs(el.scrollTop - max) <= 1 ? 'end' : el.scrollTop <= 1 ? 'start' : 'last-anchor']);
		}
		// A script's own animation (motion's element.animate) changes nothing in the DOM: its keyframes and timing are recorded.
		const own = el.getAnimations().filter((a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition) && a.effect instanceof KeyframeEffect && a.effect.target === el);
		if (own.length)
			live.push([
				'.animate',
				JSON.stringify(
					own.map((a) => {
						const effect = a.effect as KeyframeEffect;
						const t = effect.getTiming();
						return { k: effect.getKeyframes().map(({ computedOffset: _, ...k }) => k), d: t.duration, e: t.easing, l: t.delay, f: t.fill };
					}),
				),
			]);
		return { id: id(el), tag: el.tagName.toLowerCase(), attrs: [...[...el.attributes].map((a) => [a.name, value(el, a)]), ...live], kids };
	};
	return snap(s.root);
}

async function snapshot(page: Page): Promise<SceneNode> {
	return (await page.evaluate(snapshotIn)) as SceneNode;
}

/** What trackWork gives the page: the hold turned on and off, how many timers it holds, and the time a frame is filmed at. */
type Hold = { on: () => void; off: () => void; held: () => number; now: () => number };

/**
 * Init script (self-contained), run after the still clock (check/freeze.ts) is installed: what the page has under way
 * that it started itself and will finish without a timer (a fetch, a script or stylesheet it added still loading, as a
 * lazily loaded module does, a scheduler slice posted and not yet run, as React's render is), and a hold on the page's
 * timers while it has. With the hold on, a timer the still clock fires while that work is under way has its handler wait
 * until the work is done, in the order they fired; a frame is filmed at the due time of the last handler that ran. So
 * what a tick started is filmed at that tick on any machine: a highlighter's grammar, loading while a stream ticked
 * every 16 ms, was filmed at whichever tick real time reached (/docs/ai-elements/radix/chat, reuse audit run 49151154639).
 * It wraps the still clock's own setTimeout and setInterval, so the clock itself is unchanged.
 */
export function trackWork(): void {
	const g = globalThis as typeof globalThis & { __mmHold__?: Hold };
	if (g.__mmHold__) return;
	const clock = performance.now.bind(performance);
	let open = 0;
	const started = () => {
		open++;
		let ended = false;
		return () => {
			if (ended) return;
			ended = true;
			open--;
		};
	};
	const realFetch = g.fetch;
	if (typeof realFetch === 'function')
		g.fetch = function (this: unknown, ...args: Parameters<typeof fetch>) {
			const end = started();
			try {
				const p = realFetch.apply(this, args);
				p.then(end, end);
				return p;
			} catch (error) {
				end();
				throw error;
			}
		} as typeof fetch;
	const loads = (el: Element) => (el instanceof HTMLScriptElement && el.src !== '') || (el instanceof HTMLLinkElement && ['stylesheet', 'preload', 'modulepreload'].includes(el.rel) && el.href !== '');
	const watch = () =>
		new MutationObserver((records) => {
			for (const r of records)
				for (const node of r.addedNodes) {
					if (!(node instanceof Element) || !loads(node)) continue;
					const end = started();
					node.addEventListener('load', end, { once: true });
					node.addEventListener('error', end, { once: true });
				}
		}).observe(document, { subtree: true, childList: true });
	if (document.readyState === 'loading') addEventListener('DOMContentLoaded', watch, { once: true });
	else watch();
	// Held handlers are let go once a frame has been drawn, in a task of their own, never among a frame's callbacks: there, one
	// ran before a callback the page asked for a frame earlier (a scroller sizing its spacer two frames after its
	// ResizeObserver) and that size was filmed at the next tick (unit tests on CI, merge queue run 49190159601). The port is
	// the hold's own, posted to and listened on past the wraps below, so it is not counted as the page's work.
	const realPost = MessagePort.prototype.postMessage;
	const drawn = new MessageChannel();
	drawn.port1.addEventListener('message', () => flush());
	drawn.port1.start();
	const afterFrame = () => raf(() => realPost.call(drawn.port2, null));
	// A framework scheduler (React's) posts to a MessageChannel for each slice of work: a slice posted and not yet run is under way.
	let posted = 0;
	let delivered = 0;
	let lastPost = Number.NEGATIVE_INFINITY;
	if (typeof MessagePort === 'function') {
		const post = MessagePort.prototype.postMessage;
		MessagePort.prototype.postMessage = function (this: MessagePort, ...args: unknown[]) {
			posted++;
			lastPost = clock();
			return (post as (...a: unknown[]) => void).apply(this, args);
		} as MessagePort['postMessage'];
		const own = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage');
		const handlers = new WeakMap<MessagePort, unknown>();
		if (own?.set && own.get)
			Object.defineProperty(MessagePort.prototype, 'onmessage', {
				configurable: true,
				enumerable: own.enumerable ?? true,
				get(this: MessagePort) {
					return handlers.has(this) ? handlers.get(this) : own.get!.call(this);
				},
				set(this: MessagePort, fn: unknown) {
					handlers.set(this, fn);
					own.set!.call(
						this,
						typeof fn === 'function'
							? function (this: MessagePort, event: MessageEvent) {
									delivered++;
									return (fn as (e: MessageEvent) => unknown).call(this, event);
								}
							: fn,
					);
				},
			});
	}
	const raf = g.requestAnimationFrame.bind(g);
	// What a handler changed is worked in over the frames that follow, and not only by scheduler slices: a ResizeObserver
	// sizes a message scroller's spacer, a frame callback moves its scroll. A held handler waits until the page has been at
	// rest for REST frames since the last one ran (no change to the document in them). Two recordings of
	// /docs/ai-elements/radix/chat on the original served locally had the spacer sized and the scroller at its end a tick
	// apart, with a wait of two frames. A page that changes on every frame (a running animation) is at rest after the
	// frames alone, once a hold has waited a second for it.
	const REST = 3;
	let frame = 0;
	let ranAt = 0;
	let changedAt = 0;
	let restless = false;
	const frames = () => {
		frame++;
		if (holding) raf(frames);
	};
	new MutationObserver(() => void (changedAt = frame)).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
	const resting = () => frame - (restless ? ranAt : Math.max(ranAt, changedAt)) >= REST;
	// A scroll a tick started (a message scroller following a reply, smoothly) runs in real time: until it ends, and what
	// the page does once it has (the scroller's state), is the tick's work too. One recording of /docs/ai-elements/radix/chat
	// had its scroller at the end a tick before the other. Without a scrollend, 200 ms with no scroll ends it.
	let scrolled = Number.NEGATIVE_INFINITY;
	let scrolling = false;
	addEventListener('scroll', () => ((scrolling = true), (scrolled = clock())), { capture: true, passive: true });
	addEventListener('scrollend', () => void (scrolling = false), { capture: true, passive: true });
	// A message to a port nobody listens on through onmessage is never counted as run: it holds a second at most.
	const busy = () => open > 0 || (posted > delivered && clock() - lastPost < 1000) || !resting() || (scrolling && clock() - scrolled < 200);
	// The handlers held, in the order the clock fired them, each with the time it was due (the clock reads it as it fires).
	const queue: { id: unknown; at: number; run: () => void }[] = [];
	let holding = false;
	let lastRun = 0;
	let since = 0;
	const flush = () => {
		// Work that never ends (a socket's fetch left open) holds the handlers 5 s at most.
		if (holding && !restless && !resting() && clock() - since >= 1000) restless = true;
		while (queue.length && (!holding || !busy() || clock() - since >= 5000)) queue.shift()!.run();
		if (queue.length) afterFrame();
	};
	const handle = (id: { current?: unknown }, fn: (...a: unknown[]) => unknown, rest: unknown[]) =>
		function (this: unknown) {
			const at = Date.now();
			const run = () => {
				lastRun = at;
				ranAt = frame;
				fn.apply(this, rest);
			};
			if (!holding || (!queue.length && !busy())) return void run();
			if (!queue.length) {
				since = clock();
				afterFrame();
			}
			queue.push({ id: id.current, at, run });
		};
	const setT = g.setTimeout;
	const setI = g.setInterval;
	const clear = g.clearTimeout;
	g.setTimeout = function (handler: TimerHandler, ms?: number, ...rest: unknown[]) {
		if (typeof handler !== 'function') return setT(handler, ms, ...rest);
		const id: { current?: unknown } = {};
		id.current = setT(handle(id, handler as (...a: unknown[]) => unknown, rest), ms);
		return id.current as ReturnType<typeof setTimeout>;
	} as typeof setTimeout;
	g.setInterval = function (handler: TimerHandler, ms?: number, ...rest: unknown[]) {
		if (typeof handler !== 'function') return setI(handler, ms, ...rest);
		const id: { current?: unknown } = {};
		id.current = setI(handle(id, handler as (...a: unknown[]) => unknown, rest), ms);
		return id.current as ReturnType<typeof setInterval>;
	} as typeof setInterval;
	g.clearTimeout = function (id?: Parameters<typeof clearTimeout>[0]) {
		for (let i = queue.length - 1; i >= 0; i--) if (queue[i]!.id === id) queue.splice(i, 1);
		return clear(id);
	} as typeof clearTimeout;
	g.clearInterval = g.clearTimeout as typeof clearInterval;
	const hold: Hold = {
		on: () => {
			holding = true;
			restless = false;
			lastRun = Date.now();
			raf(frames);
		},
		off: () => {
			holding = false;
			flush();
		},
		held: () => queue.length,
		now: () => (holding ? lastRun : Date.now()),
	};
	Object.defineProperty(g, '__mmHold__', { value: hold });
}

async function startRecording(page: Page): Promise<void> {
	await page.evaluate(() => {
		const w = window as unknown as { __mmScene: { root: Element; frames: { t: number; tree: unknown }[]; t0: number; last: number; observer?: MutationObserver; pending: boolean }; __mmSnap: () => unknown };
		const s = w.__mmScene as typeof w.__mmScene & { at?: number; clicked?: boolean };
		s.frames = [];
		s.t0 = performance.now();
		s.last = s.t0;
		s.clicked = false;
		s.observer?.disconnect();
		// A frame's time is on the page's still clock (Date.now, check/freeze.ts), which moves only when a timer fires, to the
		// time it was due: the demo's own timers set it, exactly, on any machine. Timed in real time, with a frame on the next
		// animation frame, two visits of one demo recorded frames 20 and 5 ms in, 21 frames and 20, and a stream caught at
		// "One " and at "One test " (scratch run 48678995032). So each change is taken as the task that made it ends, and a
		// later change at the same time replaces it: a frame per time the demo's own program moved to. A field's use starts
		// as it is given text or a key. (`last`, in real time, only tells when the demo went still.)
		const hold = (globalThis as { __mmHold__?: Hold }).__mmHold__;
		hold?.on();
		const still = () => hold?.now() ?? Date.now();
		for (const type of ['click', 'input', 'keydown'])
			document.addEventListener(
				type,
				() => {
					if (s.clicked) return;
					s.clicked = true;
					s.t0 = still();
				},
				{ capture: true, once: true },
			);
		s.t0 = still();
		s.observer = new MutationObserver(() => {
			s.last = performance.now();
			const t = Math.max(0, still() - s.t0);
			const frame = { t, tree: w.__mmSnap() };
			if (s.frames.at(-1)?.t === t) s.frames[s.frames.length - 1] = frame;
			else s.frames.push(frame);
		});
		s.observer.observe(s.root, { subtree: true, childList: true, attributes: true, characterData: true });
	});
}

// A demo that waits on a timer of its own (a stream's pause between steps) is not done, however long it has been still.
const PAUSE_MS = 5000;

/** Waits until the demo has been still for `settle` with no timer of its page due within PAUSE_MS, or `max` has passed. */
async function untilUseEnds(page: Page, settle: number, max: number): Promise<void> {
	const started = Date.now();
	for (;;) {
		await page.waitForTimeout(100);
		const left = max - (Date.now() - started);
		const { quiet, busy } = await page.evaluate((within) => {
			const s = (window as unknown as { __mmScene: { last: number } }).__mmScene;
			const settle = (globalThis as { __mmSettle__?: (within: number) => { busy: number } }).__mmSettle__;
			// A handler the hold keeps waiting is a timer still to run.
			const held = (globalThis as { __mmHold__?: Hold }).__mmHold__?.held() ?? 0;
			return { quiet: performance.now() - s.last, busy: (settle?.(within).busy ?? 0) + held };
		}, Math.min(PAUSE_MS, Math.max(0, left)));
		if ((quiet >= settle && busy === 0) || left < 0) return;
	}
}

async function stopRecording(page: Page, settle: number, max: number): Promise<Frame[]> {
	await untilUseEnds(page, settle, max);
	return page.evaluate(() => {
		const s = (window as unknown as { __mmScene: { frames: { t: number; tree: unknown }[]; observer?: MutationObserver } }).__mmScene;
		s.observer?.disconnect();
		(globalThis as { __mmHold__?: Hold }).__mmHold__?.off();
		return s.frames;
	}) as Promise<Frame[]>;
}

/**
 * Attributes a port computes from layout as the page runs (MessageScroller's scroll state): not part of what a use
 * did, so neither recorded as its values nor told apart in its states.
 */
export const LAYOUT_OWNED: Readonly<Record<string, readonly string[]>> = {
	'message-scroller': ['data-scrollable', 'data-autoscrolling', 'data-pending-scroll'],
	'message-scroller-viewport': ['data-scrollable', 'data-autoscrolling', 'data-pending-scroll'],
	'message-scroller-button': ['data-active', 'inert', 'tabindex'],
};
export const layoutOwned = (attrs: readonly (readonly [string, string])[], name: string): boolean => LAYOUT_OWNED[attrs.find(([k]) => k === 'data-slot')?.[1] ?? '']?.includes(name) === true;

// Whole ids a framework generates per mount (React's useId and the libraries' ids built on it).
const GENERATED = /base-ui-[\w:-]+|_[Rr]_[\w-]*_|«r\w+»|:r\w+:|react-aria\d*-[\w:-]+/g;
/** Text, attributes and structure, without node ids or the ids a framework generates per mount: two frames that show the same thing are one state. */
export function shape(node: SceneNode): string {
	return 'text' in node ? JSON.stringify(node.text) : `<${node.tag}${[...node.attrs].filter(([k]) => k !== '.scroll' && !layoutOwned(node.attrs, k)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => ` ${k}=${JSON.stringify(v.replace(GENERATED, '@id'))}`).join('')}>${node.kids.map(shape).join('')}</${node.tag}>`;
}

const hash = (node: SceneNode) => createHash('sha256').update(shape(node)).digest('hex').slice(0, 16);

// Runs in the page: the demo's listed controls that can be used now, each by its tag, data-slot and text, and which
// element with them it is inside the demo.
function controlsIn([selector, index, listed, text]: readonly [string, number, string, string]): string[] {
	const root = document.querySelectorAll(selector)[index]!;
	const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.getAttribute('aria-label') ?? (el.matches('textarea, input') ? el.getAttribute('placeholder') : null) ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
	const counts = new Map<string, number>();
	const out: string[] = [];
	for (const el of root.querySelectorAll(listed)) {
		const sig = sigOf(el);
		const n = counts.get(sig) ?? 0;
		counts.set(sig, n + 1);
		const r = el.getBoundingClientRect();
		if (r.width < 1 || r.height < 1 || el.matches(':disabled, [aria-disabled="true"], [inert], [inert] *')) continue;
		// A listing that names its controls by text (Replay) leaves the demo's other controls alone.
		if (text && !el.matches('textarea, input') && !new RegExp(text).test(sig.split('|')[2]!)) continue;
		if (el.matches('textarea, input:not([type]), input[type="text"], input[type="search"]')) for (const u of ['fill', 'clear', 'enter']) out.push(`${sig}#${n}|${u}`);
		else out.push(`${sig}#${n}`);
	}
	return out;
}

async function use(page: Page, selector: string, index: number, listed: string, used: string): Promise<boolean> {
	const suffix = used.slice(used.lastIndexOf('|') + 1) as (typeof FIELD_USES)[number];
	const field = FIELD_USES.includes(suffix) ? suffix : undefined;
	const control = field ? used.slice(0, -suffix.length - 1) : used;
	const handle = (
		await page.evaluateHandle(
			([selector, index, listed, control]) => {
				const root = document.querySelectorAll(selector)[index]!;
				const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.getAttribute('aria-label') ?? (el.matches('textarea, input') ? el.getAttribute('placeholder') : null) ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
				const counts = new Map<string, number>();
				for (const el of root.querySelectorAll(listed)) {
					const sig = sigOf(el);
					const n = counts.get(sig) ?? 0;
					counts.set(sig, n + 1);
					if (`${sig}#${n}` === control) return el;
				}
				return null;
			},
			[selector, index, listed, control] as const,
		)
	).asElement();
	if (!handle) return false;
	if (field) {
		if (field === 'enter') {
			await handle.focus();
			await page.keyboard.press('Enter');
		} else await handle.fill(field === 'fill' ? TYPED : '');
		return true;
	}
	// A click without the pointer passing over anything: hover cards and tooltips are their own parts' business.
	return handle.evaluate((el) => {
		(el as HTMLElement).click();
		return true;
	});
}

/**
 * Uses the listed controls of each demo on the old page, from every settled state they lead to (breadth first, within
 * `limits`), and records each use frame by frame. A state is reached again by replaying the uses that led to it.
 */
export async function captureScenes(browser: Browser, origin: string, route: string, dir: string, listed: string, limits: SceneLimits = LIMITS, text = ''): Promise<SceneCapture> {
	const file = join(dir, `${createHash('sha256').update(`scenes:8:${route}|${listed}${text ? `|text:${text}` : ''}|${JSON.stringify(limits)}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as SceneCapture, () => undefined);
	if (cached && cached.route === route) return cached;
	const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
	const scenes: Scene[] = [];
	const url = new URL(route, origin).href;
	const PREVIEW = '[data-slot="preview"]';
	const fresh = async (index: number) => {
		current = index;
		await loadPage(page, url);
		await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
		await page.waitForTimeout(600);
		await page.evaluate(install, [PREVIEW, index] as const);
		await page.evaluate(() => {
			(window as unknown as { __mmSnap: unknown }).__mmSnap = (globalThis as unknown as { __mmSnapshot: () => unknown }).__mmSnapshot;
		});
	};
	const replay = async (control: string) => {
		await startRecording(page);
		await use(page, PREVIEW, current, listed, control);
		await stopRecording(page, limits.settle, limits.max);
	};
	let current = 0;
	try {
		await page.addInitScript(`globalThis.__mmSnapshot = ${snapshotIn.toString()};`);
		await page.addInitScript(trackSettle);
		await page.addInitScript(trackWork);
		await loadPage(page, url);
		await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
		const demos = await page.evaluate(([selector, listed, text]) => {
			const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
			const counts = new Map<string, number>();
			const order = new Map<Element, number>();
			for (const el of document.body.querySelectorAll('*')) {
				const sig = sigOf(el);
				order.set(el, counts.get(sig) ?? 0);
				counts.set(sig, (counts.get(sig) ?? 0) + 1);
			}
			const named = (el: Element) => !text || el.matches('textarea, input') || new RegExp(text).test((el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60));
			return [...document.querySelectorAll(selector)].map((el, index) => ({ index, sig: sigOf(el), nth: order.get(el) ?? 0, has: [...el.querySelectorAll(listed)].some(named) })).filter((d) => d.has);
		}, [PREVIEW, listed, text] as const);
		for (const demo of demos) {
			const skipped: string[] = [];
			const states: SceneNode[] = [];
			const byHash = new Map<string, number>();
			const paths: string[][] = [];
			const edges: Edge[] = [];
			await fresh(demo.index);
			const first = await snapshot(page);
			states.push(first);
			byHash.set(hash(first), 0);
			paths.push([]);
			// Each state's own ids: a state reached again by replay is matched to them node by node.
			const align = async (state: SceneNode) => {
				await page.evaluate((tree) => {
					const s = (window as unknown as { __mmScene: { root: Element; ids: WeakMap<Node, number>; next: number } }).__mmScene;
					// What the replayed state holds beyond the recorded one is new: it gets ids of its own at the next snapshot.
					const walk = (el: Element, node: { id: number; kids?: { id: number; text?: string }[] } | undefined) => {
						if (!node) return;
						s.ids.set(el, node.id);
						const nodes = node.kids ?? [];
						let k = 0;
						let inRun = false;
						for (const n of el.childNodes) {
							if (n.nodeType === Node.TEXT_NODE) {
								if (!inRun) s.ids.set(n, nodes[k++]?.id ?? s.next++);
								inRun = true;
								continue;
							}
							inRun = false;
							if (n instanceof Element) walk(n, nodes[k++] as never);
						}
					};
					walk(s.root, tree as never);
				}, state);
			};
			let maxId = 0;
			const bump = (node: SceneNode): void => {
				maxId = Math.max(maxId, node.id);
				if ('kids' in node) node.kids.forEach(bump);
			};
			bump(first);
			for (let at = 0; at < states.length && at < limits.states; at++) {
				if (paths[at]!.length >= limits.depth) continue;
				await fresh(demo.index);
				for (const step of paths[at]!) await replay(step);
				const controls = await page.evaluate(controlsIn, [PREVIEW, demo.index, listed, text] as const);
				for (const control of controls) {
					if (edges.some((e) => e.from === at && e.control === control)) continue;
					await fresh(demo.index);
					for (const step of paths[at]!) await replay(step);
					await snapshot(page);
					await align(states[at]!);
					await page.evaluate((next) => {
						(window as unknown as { __mmScene: { next: number } }).__mmScene.next = next;
					}, maxId + 1);
					await startRecording(page);
					if (!(await use(page, PREVIEW, demo.index, listed, control))) {
						skipped.push(`${control} from state ${at}: not usable`);
						continue;
					}
					// Frame times are the page's still clock's: taking a frame moves none of them, so none is timed again.
					const frames = await stopRecording(page, limits.settle, limits.max);
					const settled = frames.at(-1)?.tree ?? states[at]!;
					frames.forEach((f) => bump(f.tree));
					const key = hash(settled);
					let to = byHash.get(key);
					if (to === undefined) {
						if (states.length >= limits.states) {
							skipped.push(`${control} from state ${at}: past ${limits.states} states`);
							continue;
						}
						to = states.length;
						states.push(settled);
						byHash.set(key, to);
						paths.push([...paths[at]!, control]);
					}
					edges.push({ from: at, control, to, frames });
				}
			}
			scenes.push({ sig: demo.sig, nth: demo.nth, states, edges, skipped });
		}
	} finally {
		await context.close().catch(() => {});
	}
	const capture: SceneCapture = { route, scenes };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}
