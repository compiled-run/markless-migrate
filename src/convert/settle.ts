import { setTimeout as sleep } from 'node:timers/promises';
import type { BrowserContext, Frame, Page, Request } from 'playwright';

/** How long a page must have been still (no change to the document, no request ending, no scheduler slice) to be settled. */
export const STILL_MS = 100;
const POLL_MS = 20;

/**
 * Init script, run in every document before its own scripts (self-contained): counts what the page still has to run,
 * for settle. A callback that schedules itself again (a loop) does not count; what it changes in the document does.
 */
export function trackSettle(): void {
	const g = globalThis as typeof globalThis & { __mmSettle__?: (within: number) => { busy: number; still: number; later: number } };
	if (g.__mmSettle__) return;
	const clock = performance.now.bind(performance);
	const realSetTimeout = g.setTimeout;
	const realClearTimeout = g.clearTimeout;
	const realRaf = g.requestAnimationFrame?.bind(g);
	const realCancelRaf = g.cancelAnimationFrame?.bind(g);
	const keyOf = (fn: unknown, tail: string) => {
		try {
			return `${Function.prototype.toString.call(fn)}\u0000${tail}`;
		} catch {
			return `\u0000${Math.random()}`;
		}
	};
	let running: string | undefined;
	const rearms = new Map<string, number>();
	const loops = new Set<string>();
	const scheduled = (key: string) => {
		if (running !== key) return;
		const n = (rearms.get(key) ?? 0) + 1;
		rearms.set(key, n);
		if (n >= 2) loops.add(key);
	};
	const call = (key: string, fn: () => unknown) => {
		const outer = running;
		running = key;
		try {
			return fn();
		} finally {
			running = outer;
		}
	};
	const timers = new Map<unknown, { key: string; due: number }>();
	g.setTimeout = function (handler: TimerHandler, ms?: number, ...rest: unknown[]) {
		if (typeof handler !== 'function') return realSetTimeout(handler, ms, ...rest);
		const wait = Math.max(0, Number(ms) || 0);
		const key = keyOf(handler, `timeout ${wait}`);
		scheduled(key);
		const id: ReturnType<typeof setTimeout> = realSetTimeout(function (this: unknown) {
			timers.delete(id);
			return call(key, () => (handler as (...a: unknown[]) => unknown).apply(this, rest));
		}, ms);
		timers.set(id, { key, due: clock() + wait });
		return id;
	} as typeof setTimeout;
	g.clearTimeout = function (id?: Parameters<typeof clearTimeout>[0]) {
		timers.delete(id);
		return realClearTimeout(id);
	} as typeof clearTimeout;
	const frames = new Map<number, string>();
	if (realRaf && realCancelRaf) {
		g.requestAnimationFrame = function (callback: FrameRequestCallback) {
			const key = keyOf(callback, 'frame');
			scheduled(key);
			const id = realRaf((time: number) => {
				frames.delete(id);
				call(key, () => callback.call(g, time));
			});
			frames.set(id, key);
			return id;
		};
		g.cancelAnimationFrame = function (id: number) {
			frames.delete(id);
			return realCancelRaf(id);
		};
	}
	// A framework scheduler (React's) posts to a MessageChannel for each slice of work: a slice posted and not yet run is pending.
	let last = clock();
	let posted = 0;
	let delivered = 0;
	let lastPost = Number.NEGATIVE_INFINITY;
	if (typeof MessagePort === 'function') {
		const post = MessagePort.prototype.postMessage;
		MessagePort.prototype.postMessage = function (this: MessagePort, ...args: unknown[]) {
			posted++;
			last = lastPost = clock();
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
									last = clock();
									return (fn as (e: MessageEvent) => unknown).call(this, event);
								}
							: fn,
					);
				},
			});
	}
	const watch = () => new MutationObserver(() => (last = clock())).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
	if (document.documentElement) watch();
	else addEventListener('DOMContentLoaded', watch, { once: true });
	Object.defineProperty(g, '__mmSettle__', {
		value: (within: number) => {
			const now = clock();
			let busy = 0;
			for (const t of timers.values()) if (!loops.has(t.key) && t.due <= now + within) busy++;
			for (const key of frames.values()) if (!loops.has(key)) busy++;
			for (const a of document.getAnimations()) if (a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime ?? Number.POSITIVE_INFINITY)) busy++;
			// A message to a port nobody listens on through onmessage is never counted as run: it holds the wait up a second at most.
			if (posted > delivered && now - lastPost < 1000) busy++;
			let later = 0;
			for (const t of timers.values()) if (!loops.has(t.key) && t.due > now + within) later++;
			return { busy, still: now - last, later };
		},
	});
}

// Per page: the requests open, by when each started; when one last ended; when the last settle returned.
const network = new WeakMap<Page, { open: Map<Request, number>; ended: number; settled: number }>();

/** Has every page of `context` track what it still has to run, and its requests, for settle. */
export async function trackSettling(context: BrowserContext): Promise<void> {
	await context.addInitScript(trackSettle);
	const watch = (page: Page) => {
		const seen = { open: new Map<Request, number>(), ended: 0, settled: 0 };
		network.set(page, seen);
		page.on('request', (r) => void seen.open.set(r, Date.now()));
		const end = (r: Request) => {
			if (seen.open.delete(r)) seen.ended = Date.now();
		};
		page.on('requestfinished', end);
		page.on('requestfailed', end);
	};
	for (const page of context.pages()) watch(page);
	context.on('page', watch);
}

/**
 * Waits for what a step started, at most `capMs` (the fixed pause it replaces): until no timeout due within that time,
 * animation frame or finite animation is pending, no request the step made is open, and nothing changed the document, ran
 * a scheduler slice or ended a request for STILL_MS. A page without the tracker waits the whole `capMs`.
 */
export async function settle(page: Page, capMs: number): Promise<void> {
	const start = Date.now();
	const net = network.get(page);
	// A request still open from before the last settle (a stream, a beacon) is not this step's.
	const since = net?.settled ?? start;
	try {
		for (;;) {
			const left = capMs - (Date.now() - start);
			if (left <= 0) return;
			const seen = net && (await page.evaluate((within) => (globalThis as { __mmSettle__?: (within: number) => { busy: number; still: number; later: number } }).__mmSettle__?.(within), left).catch(() => undefined));
			// A timer due after the pause (a tooltip group's skip-delay window) makes what comes next depend on how long this step took: the whole pause, as before.
			if (!net || !seen || seen.later) return void (await page.waitForTimeout(Math.max(0, capMs - (Date.now() - start))));
			const requests = [...net.open.values()].filter((at) => at >= since).length;
			const now = Date.now();
			const short = STILL_MS - Math.min(seen.still, now - start, now - net.ended);
			if (seen.busy === 0 && requests === 0 && short <= 0) return;
			// No poll before the page can have been still for STILL_MS, and a Node timer: each Playwright call costs this process CPU.
			await sleep(Math.min(Math.max(1, Math.ceil(short / POLL_MS)) * POLL_MS, capMs - (Date.now() - start)));
		}
	} finally {
		if (net) net.settled = Date.now();
	}
}

/**
 * Waits, at most `capMs`, until the page's scripts have stopped drawing: no animation frame or finite animation pending,
 * no timer due within the wait, and the document unchanged for STILL_MS. Unlike `settle`, a timer due later does not
 * hold it to the cap. Returns how long it waited, or undefined where the cap was reached.
 */
export async function scriptsStill(page: Page, capMs: number): Promise<number | undefined> {
	const start = Date.now();
	let navigated = false;
	let commits = 0;
	let wake: (() => void) | undefined;
	const onNavigated = (frame: Frame) => {
		if (frame !== page.mainFrame()) return;
		commits++;
		wake?.();
	};
	page.on('framenavigated', onNavigated);
	try {
		for (;;) {
			const left = capMs - (Date.now() - start);
			if (left <= 0) return undefined;
			const commitsBefore = commits;
			let seen: { busy: number; still: number } | undefined;
			try {
				seen = await page.evaluate((within) => (globalThis as { __mmSettle__?: (within: number) => { busy: number; still: number } }).__mmSettle__?.(within), left);
			} catch (error) {
				// A page that navigates itself is read on the page it went to, once its commit is seen: until then the old page's load holds.
				if (navigated || !/Execution context was destroyed/.test(String(error))) throw error;
				navigated = true;
				if (commits === commitsBefore) {
					let timer: NodeJS.Timeout | undefined;
					await new Promise<void>((done) => {
						wake = done;
						timer = setTimeout(done, left);
					});
					clearTimeout(timer);
					wake = undefined;
				}
				await page.waitForLoadState('load');
				continue;
			}
			if (!seen) throw new Error('scriptsStill: the page has no settle tracker (trackSettling on its context before it loads)');
			if (seen.busy === 0 && seen.still >= STILL_MS) return Date.now() - start;
			await page.waitForTimeout(Math.min(POLL_MS, left));
		}
	} finally {
		page.off('framenavigated', onNavigated);
	}
}

/** Waits until no request is open on the page and none has ended for STILL_MS, at most `capMs`: what a load still fetches. */
export async function requestsDone(page: Page, capMs: number): Promise<void> {
	const net = network.get(page);
	if (!net) return void (await page.waitForLoadState('networkidle', { timeout: capMs }).catch(() => {}));
	const start = Date.now();
	while (Date.now() - start < capMs && (net.open.size || Date.now() - net.ended < STILL_MS)) await page.waitForTimeout(POLL_MS);
}

/** The longest `atRest` waits for what a step started to stop drawing: recharts draws a chart's new data for 1.5 s. */
export const REST_CAP_MS = 3000;
/** Animation frames with no change to the document that make a page at rest (at least this many frames pass first). */
const REST_FRAMES = 3;
/** The most one frame adds to the time `atRest` counts against its cap: a frame held longer was a script holding the main thread. */
const FRAME_COUNTED_MS = 100;

/**
 * Waits, at most `capMs`, until what a step started has come to rest: at least REST_FRAMES animation frames pass, and the
 * document did not change during the last REST_FRAMES of them. A frame's work is then done (Base UI takes a popup's
 * data-starting-style off a frame after mounting it) and a script's animation has ended (recharts redraws a chart whose
 * data a use changed for 1.5 s, past the use's settle, which ends at its cap while the chart still changes): read at
 * once, two recordings of one route caught a chart's clip at 83.6 px and 109.4 px and a menu with and without its
 * starting style (reuse audit, run 49036467520). Where the page is tracked (trackSettling), no scheduler slice may have run
 * during those frames either: recharts animates by frames that change nothing for 1.4 s before it swaps its plain layer in, and
 * that swap, read in the next use, was what one recording of /examples/dashboard revealed and the other not (record-twice,
 * run 49068446608). Without the tracker it waits on the document alone. A page still changing at the cap is
 * marked, and later steps on that document wait only the frames: its changes never end, so waiting for them buys nothing.
 * The cap counts the time the page spent drawing, a frame held past FRAME_COUNTED_MS counted as that: a script holding the
 * main thread is not the page changing. Counted by the clock, a client hydrating for 2.5 s (/examples/dashboard with the
 * CPU slowed 4 times) took most of the cap, the cap came while the chart still drew, and its swap landed in a later use on
 * one recording and not the other (record-twice, run 49108657627).
 * Returns false where the cap was reached.
 */
export async function atRest(page: Page, capMs = REST_CAP_MS): Promise<boolean> {
	return page
		.evaluate(
			({ capMs, frames, frameMs }) =>
				new Promise<boolean>((done) => {
					const w = window as unknown as { __mmNeverRests?: boolean };
					// The time counted against the cap: each frame's, at most FRAME_COUNTED_MS.
					let counted = 0;
					let changedAt = 0;
					let frame = 0;
					// When each frame began: the frames the rest is measured over.
					const at: number[] = [performance.now()];
					const observer = new MutationObserver(() => (changedAt = frame));
					observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
					let over = false;
					// A document that draws no frames (one being left) ends once none has come for longer than the cap.
					let late = setTimeout(() => end(false), capMs + 500);
					const end = (rested: boolean) => {
						if (over) return;
						over = true;
						clearTimeout(late);
						observer.disconnect();
						if (!rested) w.__mmNeverRests = true;
						done(rested);
					};
					const tick = () => {
						if (over) return;
						frame++;
						at[frame] = performance.now();
						counted += Math.min(frameMs, at[frame]! - at[frame - 1]!);
						clearTimeout(late);
						late = setTimeout(() => end(false), capMs + 500);
						// A script animating with no change to the document (recharts between its first frames and the swap that ends
						// its animation) still runs a scheduler slice each frame: where the page is tracked, none may have run during
						// the same last frames either. Measured over those frames, not a fixed STILL_MS: an idle page still rests in
						// REST_FRAMES frames (the choices recorder waits once per option, thousands of times a route).
						const scripts = (window as unknown as { __mmSettle__?: (within: number) => { still: number } }).__mmSettle__?.(0);
						const quiet = frame - changedAt >= frames && (!scripts || scripts.still >= at[frame]! - at[frame - frames]!);
						if (frame >= frames && (w.__mmNeverRests || quiet)) return end(true);
						if (counted >= capMs) return end(false);
						requestAnimationFrame(tick);
					};
					requestAnimationFrame(tick);
				}),
			{ capMs, frames: REST_FRAMES, frameMs: FRAME_COUNTED_MS },
		)
		.catch(() => true);
}
