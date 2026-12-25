import type { Browser, Page, Request, Response } from 'playwright';
import { pageFunctions } from 'lighthouse/core/lib/page-functions.js';
import { appHeaders, openPage, type SideEnv } from './browser.ts';
import { request as fetchApp } from './http.ts';
import { locate, quiet, type RecordedJourney, type Step } from './journeys.ts';
import { describeStep, describeTarget } from './journeys-compare.ts';
import type { Failure, Viewport } from './types.ts';
import { BUDGET_DECIDED_FROM, BUDGET_MAX_RUNS, budgetPairs, calibratedRate, failuresOf, oldReference, ROBUST_RUNS, SLACK_MS, SLACK_RATIO, speeds, speedTiming, timeOf, verdictFor, worstOf } from './responsiveness-compare.ts';
import { holdIdleWork } from './idle.ts';
import { loadPage } from './infrastructure.ts';
import { mannWhitneyGreater, median, SIGNIFICANCE } from './stats.ts';
import { judgeInTurn, judgeTiming, type Samples } from './timing-verdicts.ts';
import { DEFAULT_LATENCY_MS, TimedNetwork } from './timing-network.ts';
import { DEFAULT_BUDGET_MS, DEFAULT_CPU, msText } from './responsiveness-summary.ts';

export type SpeedName = 'desktop' | 'throttled';

export interface Speed {
	readonly name: SpeedName;
	readonly label: string;
	readonly cpu: number;
	readonly viewport: Viewport;
}

export interface ResponsivenessOptions {
	/** First in-page interaction at the throttled speed must answer within this; default 200 ms. */
	readonly budgetMs?: number;
	/** CPU slowdown of the mobile speed; default 4. */
	readonly cpu?: number;
	/** At most this many controls measured per route, in-page controls first; default 16. */
	readonly maxControls?: number;
	/** At most this many internal links measured per route, within maxControls; default 6. */
	readonly maxLinks?: number;
	/** Every response reaches the page this long after it was asked for, on both sides, from a copy fetched once; default 40 ms. */
	readonly latencyMs?: number;
	/** Set the slowdown from this runner's benchmarkIndex so `cpu` is the same machine speed on every runner (calibratedRate); default true. */
	readonly calibrate?: boolean;
}

const DEFAULT_MAX_CONTROLS = 16;
const DEFAULT_MAX_LINKS = 6;
const CONCURRENCY = 2;

export interface Fetch {
	readonly url: string;
	readonly kind: 'code' | 'data' | 'asset';
	readonly bytes: number;
	/** When the request started, from the pointer going down (or the first key), by the network's clock: a few ms either side of 0 is the same moment. */
	readonly startMs?: number;
	/** A `<link>` hint for it (modulepreload, preload or prefetch) was in the document when the pointer went down. */
	readonly hint?: true;
}

export interface LongTask {
	readonly ms: number;
	/** The script that ran longest in it: URL, function and what invoked it. */
	readonly script?: string;
}

export interface Server {
	/** The app's time to answer the document, the whole response as the checker fetched it the first time, network included: reported, not part of the timing. */
	readonly ttfb: number;
	/** The same document fetched again by the checker straight after, so a function that just started is warm. */
	readonly warmTtfb?: number;
	readonly htmlBytes: number;
	/** What the host says about the document: `x-vercel-cache: HIT`, `age: 30`, `cache-control`... */
	readonly served?: string;
}

export interface Sample {
	/** Trusted pointerdown (or first keydown when typing) to the next frame after its visible result; Event Timing duration when that is longer. */
	readonly ms?: number;
	/** `changed`: the page changed in place; `navigated`: the URL changed in the same document; `reloaded`: a new document loaded; `none`: nothing visible changed. */
	readonly result: 'changed' | 'navigated' | 'reloaded' | 'none';
	readonly eventMs?: number;
	/** The same interaction again on the same page. */
	readonly warmMs?: number;
	readonly fetches: readonly Fetch[];
	readonly longTasks: readonly LongTask[];
	/** Scripts first evaluated during the interaction (a framework runtime starting). */
	readonly evaluated: readonly string[];
	/** Prefetch hints and prefetched resources on the page when the pointer went down. */
	readonly prefetch?: number;
	readonly server?: Server;
	/** A write was held back, so its timing is not the app's. */
	readonly heldBack?: boolean;
	/** A response the interaction needed was fetched from the app during it, so the run waited on the network: it is measured again. */
	readonly cold?: boolean;
	readonly failed?: string;
}

export interface SpeedTiming {
	readonly speed: SpeedName;
	readonly old: readonly Sample[];
	readonly new: readonly Sample[];
	/** What the verdict used: the slower OLD run, and the NEW run kept (the slower when every run exceeded, else the faster). */
	readonly oldMs?: number;
	readonly newMs?: number;
	/** Difference between repeated runs, per side, when the control was measured twice. */
	readonly spread?: { readonly old: number; readonly new: number };
	readonly ok: boolean;
	readonly problems: readonly string[];
	readonly cause?: string;
	/** How the verdict was reached when it is not the usual one: the old app over the budget too, so the new one is held to the old. */
	readonly note?: string;
	/** Why this runner could not time the control: the old page's own runs scattered past NOISE_BOUND. Never green. */
	readonly noisy?: string;
}

export interface ControlTiming {
	readonly control: string;
	readonly step: string;
	readonly kind: 'in-page' | 'navigation';
	readonly speeds: readonly SpeedTiming[];
}

export interface Worst {
	readonly control: string;
	readonly old?: number;
	readonly new?: number;
	/** The slowest OLD time on the route, of whichever control, for the run's headline. */
	readonly slowestOld?: number;
}

export interface Responsiveness {
	readonly budgetMs: number;
	/** The nominal slowdown the rows are named by (`4x CPU`). */
	readonly cpu: number;
	/** The slowdown applied on this runner so `cpu` means the same machine speed on every runner, and the benchmarkIndex it was set from (calibratedRate). */
	readonly rate?: number;
	readonly benchmarkIndex?: number;
	/** The fixed latency every response had on both sides. */
	readonly latencyMs?: number;
	readonly controls: readonly ControlTiming[];
	readonly notMeasured: readonly { readonly control: string; readonly reason: string }[];
	/** The slowest new first interaction per speed, and the slowest new navigation. */
	readonly worst: { readonly interaction?: Partial<Record<SpeedName, Worst>>; readonly navigation?: Partial<Record<SpeedName, Worst>> };
}

/** In-page probe, run before the page's own scripts in every document: must stay self-contained. */
export function responsivenessProbe(): void {
	if (window !== window.top) return;
	const realOrigin = (Object.getOwnPropertyDescriptor(Performance.prototype, 'timeOrigin')!.get as () => number).call(performance);
	type Frame = { start: number; duration: number; scripts: { url: string; fn: string; invoker: string; type: string; duration: number; start: number }[] };
	const s = {
		down: -1,
		change: -1,
		paint: -1,
		urlAt: -1,
		navChange: -1,
		navPaint: -1,
		prefetch: 0,
		url: location.href,
		events: [] as { duration: number; start: number }[],
		frames: [] as Frame[],
		hints: [] as string[],
	};
	const noisy = new WeakSet<Node>();
	let armed = false;
	const paintAfter = (set: (t: number) => void) =>
		requestAnimationFrame(() => {
			const channel = new MessageChannel();
			channel.port1.onmessage = () => set(performance.now());
			channel.port2.postMessage(0);
		});
	// The page's main content: main, [role=main] or article, else the body child holding the most text.
	const region = () => {
		const marked = document.querySelector('main, [role="main"], article');
		if (marked) return marked;
		const body = document.body;
		if (!body) return document.documentElement;
		let best: Element = body;
		let most = -1;
		for (const child of body.children) {
			// A script's innerText is its source (Next's RSC payload): only rendered children hold content.
			if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(child.tagName) || !child.checkVisibility()) continue;
			const n = (child as HTMLElement).innerText?.length ?? 0;
			if (n > most) [best, most] = [child, n];
		}
		return best;
	};
	const contentText = () => ((region() as HTMLElement).innerText ?? region().textContent ?? '').trim();
	let beforeText = '';
	// Navigation ends on the first frame after the URL has changed and the main content no longer shows the previous page.
	const navigated = (now: number) => {
		if (s.down < 0 || s.navChange >= 0 || location.href === s.url) return;
		if (s.urlAt < 0) s.urlAt = now;
		if (contentText() === beforeText) return;
		s.navChange = now;
		paintAfter((t) => (s.navPaint = t));
	};
	const shell = (r: MutationRecord) => {
		const t = r.target;
		if (r.type === 'attributes' && (t === document.documentElement || t === document.head || t === document.body)) return true;
		return Boolean(document.head?.contains(t));
	};
	new MutationObserver((records) => {
		const now = performance.now();
		let content = false;
		for (const r of records) {
			// A node that changed between arming and the pointer going down (a clock, a carousel) is not the interaction's result.
			if (s.down < 0) {
				if (armed) noisy.add(r.target);
				continue;
			}
			if (noisy.has(r.target)) continue;
			if (s.change < 0) {
				s.change = now;
				paintAfter((t) => (s.paint = t));
			}
			if (!shell(r)) content = true;
		}
		if (content || (s.urlAt < 0 && location.href !== s.url)) navigated(now);
	}).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
	const onUrl = () => navigated(performance.now());
	(globalThis as unknown as { navigation?: EventTarget }).navigation?.addEventListener('currententrychange', onUrl);
	addEventListener('popstate', onUrl);
	const start = (e: Event) => {
		if (!e.isTrusted || s.down >= 0) return;
		s.down = e.timeStamp;
		s.url = location.href;
		beforeText = contentText();
		s.prefetch = document.querySelectorAll('link[rel~="prefetch"], link[rel~="prerender"], link[rel~="modulepreload"], script[type="speculationrules"]').length;
		s.hints = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="modulepreload"], link[rel~="preload"], link[rel~="prefetch"]')].map((l) => l.href);
		(globalThis as unknown as { __mmDown?: (at: number) => void }).__mmDown?.(realOrigin + e.timeStamp);
	};
	addEventListener('pointerdown', start, { capture: true });
	addEventListener('keydown', start, { capture: true });
	try {
		new PerformanceObserver((list) => {
			for (const e of list.getEntries() as (PerformanceEntry & { interactionId?: number })[]) if (e.interactionId) s.events.push({ duration: e.duration, start: e.startTime });
		}).observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit);
		new PerformanceObserver((list) => {
			for (const e of list.getEntries() as unknown as { startTime: number; duration: number; scripts: { sourceURL: string; sourceFunctionName: string; invoker: string; invokerType: string; duration: number; startTime: number }[] }[]) {
				s.frames.push({ start: e.startTime, duration: e.duration, scripts: e.scripts.map((x) => ({ url: x.sourceURL, fn: x.sourceFunctionName, invoker: x.invoker, type: x.invokerType, duration: x.duration, start: x.startTime })) });
			}
		}).observe({ type: 'long-animation-frame', buffered: true });
	} catch {}
	Object.defineProperty(globalThis, '__mmResponsiveness', {
		value: {
			read: () => ({
				...s,
				events: s.events.filter((e) => e.start >= s.down - 1),
				frames: s.frames.filter((f) => s.down >= 0 && f.start + f.duration >= s.down),
			}),
			arm: () => {
				armed = true;
			},
			reset: () => {
				Object.assign(s, { down: -1, change: -1, paint: -1, urlAt: -1, navChange: -1, navPaint: -1, prefetch: 0, url: location.href, events: [], frames: [], hints: [] });
			},
			loaded: () => {
				const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
				const paints = performance.getEntriesByType('paint');
				const fcp = paints.find((p) => p.name === 'first-contentful-paint') ?? paints.find((p) => p.name === 'first-paint');
				return { origin: realOrigin, fcp: fcp?.startTime, ttfb: nav ? nav.responseStart - nav.requestStart : undefined, bytes: nav?.encodedBodySize ?? 0 };
			},
		},
	});
}

interface ProbeState {
	down: number;
	change: number;
	paint: number;
	urlAt: number;
	navChange: number;
	navPaint: number;
	prefetch: number;
	events: { duration: number; start: number }[];
	frames: { start: number; duration: number; scripts: { url: string; fn: string; invoker: string; type: string; duration: number; start: number }[] }[];
	hints: string[];
}

const NOISE_WINDOW_MS = 300;
const probeCall = (page: Page, name: 'arm' | 'reset') => page.evaluate((n) => (globalThis as unknown as { __mmResponsiveness?: Record<string, () => void> }).__mmResponsiveness?.[n]?.(), name).catch(() => {});
const readProbe = (page: Page) => page.evaluate(() => (globalThis as unknown as { __mmResponsiveness?: { read(): unknown } }).__mmResponsiveness?.read() as ProbeState | undefined).catch(() => undefined);
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const LONG_TASK_MS = 50;

export function fetchKind(resourceType: string, url: string, contentType: string): Fetch['kind'] {
	if (resourceType === 'script' || /javascript|ecmascript|wasm/.test(contentType) || /\.(m?js|wasm)(\?|$)/.test(new URL(url).pathname)) return 'code';
	if (['fetch', 'xhr', 'document', 'eventsource', 'websocket'].includes(resourceType)) return 'data';
	return 'asset';
}

const short = (url: string, origin: string) => {
	try {
		const u = new URL(url);
		return u.origin === new URL(origin).origin ? u.pathname + u.search : `${u.host}${u.pathname}`;
	} catch {
		return url || '(inline)';
	}
};

/** Plays the step as a person would: real mouse or touch input, keystrokes for typing. */
async function act(page: Page, step: Step, touch: boolean): Promise<void> {
	const target = locate(page, step.target);
	const options = { timeout: 5_000 };
	if (step.action === 'fill') {
		await target.focus(options);
		await page.keyboard.type(step.value);
		return;
	}
	if (step.action === 'submit') {
		for (const field of step.fields) {
			if (field.check) await locate(page, field.target).check(options);
			else await locate(page, field.target).fill(field.value, options);
		}
	}
	await (touch ? target.tap(options) : target.click(options));
}

function measurable(step: Step): boolean {
	return step.action === 'click' || step.action === 'fill' || step.action === 'submit';
}

/** One fresh page load, one first interaction, and the same interaction again when it stayed on the page. */
export async function measureOnce(browser: Browser, env: SideEnv, route: string, speed: Speed, step: Step, settleMs = 5_000, network?: TimedNetwork): Promise<Sample> {
	// The clock runs in real time while timing, so a debounce waits from the last keystroke as it does for a person.
	const timed: SideEnv = env.freeze ? { ...env, freeze: { ...env.freeze, clock: 'ticking' } } : env;
	let watched: Request[] | undefined;
	let cold = false;
	const { context, page, log } = await openPage(browser, timed, speed.viewport, { sameOriginOnly: true, ...(network ? { timed: { network, miss: () => void (watched && (cold = true)) } } : {}) });
	try {
		let downAt: number | undefined;
		await context.exposeBinding('__mmDown', (_source, at: number) => {
			downAt ??= at;
		});
		await context.addInitScript(responsivenessProbe);
		await context.addInitScript(holdIdleWork);
		if (speed.cpu > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: speed.cpu });
		page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}));
		context.on('page', (popup) => (popup !== page ? popup.close().catch(() => {}) : undefined));
		const pending = new Set<Request>();
		let documents = 0;
		let documentResponse: Response | undefined;
		page.on('request', (r) => {
			pending.add(r);
			watched?.push(r);
			if (r.isNavigationRequest() && r.frame() === page.mainFrame()) documents++;
		});
		page.on('requestfinished', (r) => pending.delete(r));
		page.on('requestfailed', (r) => pending.delete(r));
		page.on('response', (r) => {
			if (watched && r.request().isNavigationRequest() && r.frame() === page.mainFrame()) documentResponse = r;
		});
		const inflight = () => pending.size;
		const navigations = () => documents;
		await loadPage(page, new URL(route, env.origin).href);
		await quiet(page, inflight, navigations);
		// The first interaction lands once what the load started has finished on that side (a 2 s hero animation): timed from load, the side that loads sooner taps into its own animation.
		await page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime ?? Infinity))), undefined, { timeout: 4_000, polling: 50 }).catch(() => {});
		await probeCall(page, 'arm');
		await sleep(NOISE_WINDOW_MS);
		watched = [];
		const writesBefore = log.writes.length;
		const before = documents;
		if (!(await locate(page, step.target).isVisible().catch(() => false))) return { result: 'none', fetches: [], longTasks: [], evaluated: [], failed: `${describeTarget(step.target)} is not shown at ${speed.viewport.width}x${speed.viewport.height}` };
		try {
			await act(page, step, speed.viewport.isMobile);
		} catch (error) {
			return { result: 'none', fetches: [], longTasks: [], evaluated: [], failed: `${describeTarget(step.target)} could not be used: ${(error as Error).message.split('\n')[0]}` };
		}
		const deadline = Date.now() + settleMs;
		await quiet(page, inflight, navigations);
		// A URL change whose content never differs (a hash link, a query filter) is not waited on to the full deadline.
		const contentDeadline = Math.min(deadline, Date.now() + 2_000);
		const reloaded = documents > before;
		let state: ProbeState | undefined;
		let ms: number | undefined;
		let result: Sample['result'] = 'none';
		let server: Server | undefined;
		if (reloaded && (documentResponse?.status() ?? 200) >= 400) {
			const at = short(documentResponse!.url(), env.origin);
			return { result: 'reloaded', fetches: [], longTasks: [], evaluated: [], failed: `the link leads to ${at}, which answers ${documentResponse!.status()}` };
		}
		if (reloaded) {
			result = 'reloaded';
			let loaded: { origin: number; fcp?: number; ttfb?: number; bytes: number } | undefined;
			while (Date.now() < deadline) {
				loaded = await page.evaluate(() => (globalThis as unknown as { __mmResponsiveness?: { loaded(): unknown } }).__mmResponsiveness?.loaded() as { origin: number; fcp?: number; ttfb?: number; bytes: number } | undefined).catch(() => undefined);
				if (loaded?.fcp !== undefined) break;
				await sleep(50);
			}
			if (loaded?.fcp !== undefined && downAt !== undefined) ms = Math.max(0, loaded.origin + loaded.fcp - downAt);
			if (loaded?.ttfb !== undefined) {
				const url = documentResponse?.url();
				const warmTtfb = url && new URL(url).origin === new URL(env.origin).origin ? await warmServer(env, url) : undefined;
				server = { ttfb: (url ? network?.serverMs(url) : undefined) ?? Math.round(loaded.ttfb), ...(warmTtfb !== undefined ? { warmTtfb } : {}), htmlBytes: loaded.bytes, ...servedBy(documentResponse) };
			}
		} else {
			while (Date.now() < deadline) {
				state = await readProbe(page);
				const content = state && state.urlAt >= 0 && state.navPaint < 0 && Date.now() < contentDeadline;
				if (!state || !((state.change >= 0 && state.paint < 0) || content)) break;
				await sleep(25);
			}
			if (state && state.down >= 0) {
				const eventMs = state.events.length ? Math.max(...state.events.map((e) => e.duration)) : undefined;
				if (state.urlAt >= 0) {
					result = 'navigated';
					if (state.navPaint >= 0) ms = Math.max(state.navPaint - state.down, eventMs ?? 0);
				} else if (state.paint >= 0) {
					result = 'changed';
					ms = Math.max(state.paint - state.down, eventMs ?? 0);
				} else if (eventMs !== undefined) ms = eventMs;
			}
		}
		const pressed = watched ?? [];
		watched = undefined;
		// The press is timed: the idle work it was pressed ahead of runs now, before the second press.
		await page.evaluate(() => (globalThis as { __markless_migrate_release_idle__?: () => void }).__markless_migrate_release_idle__?.()).catch(() => {});
		const settled = await Promise.all(
			pressed.filter((r) => !r.failure()).map(async (r) => {
				// A request still open when the timing ends (a stream, a stalled CDN) never settles its response.
				const response = await Promise.race([r.response().catch(() => null), new Promise<null>((done) => setTimeout(() => done(null), 5000))]);
				const sizes = response ? await Promise.race([r.sizes().catch(() => ({ responseBodySize: 0 })), new Promise<{ responseBodySize: number }>((done) => setTimeout(() => done({ responseBodySize: 0 }), 5000))]) : { responseBodySize: 0 };
				return { r, response, bytes: sizes.responseBodySize };
			}),
		);
		const hints = new Set(state?.hints);
		const fetches = settled.map(({ r, response, bytes }): Fetch => {
			const started = r.timing().startTime;
			return { url: short(r.url(), env.origin), kind: fetchKind(r.resourceType(), r.url(), response?.headers()['content-type'] ?? ''), bytes, ...(downAt !== undefined && started > 0 ? { startMs: Math.round(started - downAt) } : {}), ...(hints.has(r.url()) ? { hint: true as const } : {}) };
		});
		watched = undefined;
		const longTasks = (state?.frames ?? []).filter((f) => f.duration >= LONG_TASK_MS).map((f): LongTask => {
			const top = [...f.scripts].sort((a, b) => b.duration - a.duration)[0];
			return { ms: Math.round(f.duration), ...(top ? { script: `${short(top.url, env.origin)}${top.fn ? ` ${top.fn}` : ''} (${top.invoker || top.type})` } : {}) };
		});
		const evaluated = [...new Set((state?.frames ?? []).flatMap((f) => f.scripts.filter((x) => x.type === 'classic-script' || x.type === 'module-script').map((x) => short(x.url, env.origin))))];
		const heldBack = log.writes.slice(writesBefore).some((w) => !w.sent);
		let warmMs: number | undefined;
		if (result === 'changed' && step.action !== 'submit') {
			await probeCall(page, 'reset');
			const warm = await act(page, step, speed.viewport.isMobile).then(
				() => true,
				() => false,
			);
			if (warm) {
				await quiet(page, inflight, navigations);
				const until = Date.now() + 2_000;
				let again = await readProbe(page);
				while (again && again.change >= 0 && again.paint < 0 && Date.now() < until) {
					await sleep(25);
					again = await readProbe(page);
				}
				if (again && again.down >= 0 && documents === before) {
					const eventMs = again.events.length ? Math.max(...again.events.map((e) => e.duration)) : 0;
					warmMs = again.paint >= 0 ? Math.max(again.paint - again.down, eventMs) : eventMs || undefined;
				}
			}
		}
		const eventMs = state?.events.length ? Math.max(...state.events.map((e) => e.duration)) : undefined;
		return {
			...(ms !== undefined ? { ms: Math.round(ms) } : {}),
			result,
			...(eventMs !== undefined ? { eventMs: Math.round(eventMs) } : {}),
			...(warmMs !== undefined ? { warmMs: Math.round(warmMs) } : {}),
			fetches,
			longTasks,
			evaluated,
			...(state?.prefetch ? { prefetch: state.prefetch } : {}),
			...(server ? { server } : {}),
			...(heldBack ? { heldBack } : {}),
			...(cold ? { cold } : {}),
		};
	} finally {
		await context.close().catch(() => {});
	}
}

function servedBy(response: Response | undefined): { served?: string } {
	if (!response) return {};
	const h = response.headers();
	const parts = ['x-vercel-cache', 'x-nextjs-cache', 'cf-cache-status', 'x-cache', 'age', 'cache-control', 'server'].flatMap((name) => (h[name] ? [`${name}: ${h[name]}`] : []));
	return parts.length ? { served: parts.join(', ') } : {};
}

// The first fetch opens the connection; the second, on it, is comparable to the first fetch the timing made, the whole answer.
async function warmServer(env: SideEnv, url: string): Promise<number | undefined> {
	let ttfb: number | undefined;
	for (let i = 0; i < 2; i++) {
		const started = performance.now();
		try {
			const response = await fetchApp(new URL(url, env.origin), { headers: appHeaders(env) });
			await response.arrayBuffer();
			ttfb = performance.now() - started;
		} catch {
			return undefined;
		}
	}
	return ttfb === undefined ? undefined : Math.round(ttfb);
}

/** Which first steps of the recorded journeys to time: pointer and typing steps, in-page controls before links, at most `max`. */
export function controlsToMeasure(journeys: readonly RecordedJourney[], options: { maxControls?: number; maxLinks?: number } = {}): { steps: { step: Step; navigates: boolean }[]; notMeasured: { control: string; reason: string }[] } {
	const maxControls = options.maxControls ?? DEFAULT_MAX_CONTROLS;
	const maxLinks = options.maxLinks ?? DEFAULT_MAX_LINKS;
	const firsts = new Map<string, { step: Step; navigates: boolean; failed: boolean }>();
	for (const j of journeys) {
		const step = j.steps[0];
		if (!step || j.pattern || step.action === 'live') continue;
		const key = `${step.target.role}|${step.target.name}|${step.target.nth}`;
		const prev = firsts.get(key);
		const entry = { step, navigates: Boolean(j.expected[0]?.navigated), failed: Boolean(j.expected[0]?.failed) };
		if (!prev || (!measurable(prev.step) && measurable(step))) firsts.set(key, entry);
	}
	const notMeasured: { control: string; reason: string }[] = [];
	const inPage: { step: Step; navigates: boolean }[] = [];
	const links: { step: Step; navigates: boolean }[] = [];
	for (const { step, navigates, failed } of firsts.values()) {
		const control = describeTarget(step.target);
		if (failed) notMeasured.push({ control, reason: 'it could not be used on the old page' });
		else if (!measurable(step)) notMeasured.push({ control, reason: `the journeys reach it only by ${step.action === 'press' ? 'keyboard' : 'choosing an option'}, which has no pointer input to time` });
		else (navigates ? links : inPage).push({ step, navigates });
	}
	const takeLinks = links.slice(0, Math.min(maxLinks, maxControls));
	const takeInPage = inPage.slice(0, Math.max(0, maxControls - takeLinks.length));
	for (const left of [...inPage.slice(takeInPage.length), ...links.slice(takeLinks.length)]) notMeasured.push({ control: describeTarget(left.step.target), reason: `over the ${maxControls}-control limit (${maxLinks} links) per route: raise --interaction-controls` });
	return { steps: [...takeInPage, ...takeLinks], notMeasured };
}

/** Times every pointer control and internal link the journeys exercised, on a fresh load, at desktop speed and on a throttled phone. */
export async function checkResponsiveness(browser: Browser, envs: { readonly old: SideEnv; readonly new: SideEnv }, route: string, journeys: readonly RecordedJourney[], options: ResponsivenessOptions = {}): Promise<{ responsiveness: Responsiveness; failures: Failure[] }> {
	const budgetMs = options.budgetMs ?? DEFAULT_BUDGET_MS;
	const cpu = options.cpu ?? DEFAULT_CPU;
	const picked = controlsToMeasure(journeys, options);
	const index = options.calibrate === false || !picked.steps.length ? undefined : await benchmarkIndex(browser);
	const rate = index ? calibratedRate(cpu, index) : cpu;
	const all = speeds(cpu, rate);
	const notMeasured = [...picked.notMeasured];
	const latencyMs = options.latencyMs ?? DEFAULT_LATENCY_MS;
	// One store a viewport: what a page asks for in place (a fragment) may be another at another width, under the same address.
	const networks = new Map<string, { readonly old: TimedNetwork; readonly new: TimedNetwork }>();
	const pair = pairFor(browser, envs, route, (speed) => {
		const at = networks.get(speed.viewport.name) ?? { old: new TimedNetwork(latencyMs), new: new TimedNetwork(latencyMs) };
		networks.set(speed.viewport.name, at);
		return at;
	});
	const measured = await timeControls(picked.steps, all, pair, budgetMs);
	const responsiveness: Responsiveness = { budgetMs, cpu, ...(index ? { rate, benchmarkIndex: index } : {}), latencyMs, controls: measured, notMeasured, worst: worstOf(measured) };
	return { responsiveness, failures: failuresOf(route, measured, all, budgetMs) };
}

/**
 * This runner's benchmarkIndex as Lighthouse computes it, the middle of three readings on a blank page of its own (the
 * check's pages run a frozen clock, which the benchmark times by), about three seconds; undefined when it cannot be read.
 */
export async function benchmarkIndex(browser: Browser): Promise<number | undefined> {
	const context = await browser.newContext();
	try {
		const page = await context.newPage();
		const readings: number[] = [];
		for (let k = 0; k < 3; k++) readings.push(await page.evaluate(pageFunctions.computeBenchmarkIndex));
		return Math.round(median(readings));
	} catch {
		return undefined;
	} finally {
		await context.close().catch(() => {});
	}
}

/** One old run then one new run of a control at a speed, each on a fresh page. */
export type Pair = (speed: Speed, step: Step) => Promise<{ o: Sample; n: Sample }>;

/** Every control timed and judged at every speed: its first runs, then the runs each verdict asks for before it holds. */
export async function timeControls(steps: readonly { readonly step: Step; readonly navigates: boolean }[], all: readonly Speed[], pair: Pair, budgetMs: number): Promise<ControlTiming[]> {
	const controls: ControlTiming[] = new Array(steps.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(CONCURRENCY, steps.length) }, async () => {
			while (next < steps.length) {
				const i = next++;
				const { step, navigates } = steps[i]!;
				const kind = navigates ? 'navigation' : 'in-page';
				const timings: SpeedTiming[] = [];
				for (const speed of all) {
					let first = await pair(speed, step);
					if (first.o.cold || first.n.cold || (navigates && (timeOf(kind, first.o) === undefined) !== (timeOf(kind, first.n) === undefined))) first = await pair(speed, step);
					const olds = [first.o];
					const news = [first.n];
					if (verdictFor(kind, speed, olds, news, budgetMs).rerun) {
						const again = await pair(speed, step);
						olds.push(again.o);
						news.push(again.n);
					}
					timings.push(speedTiming(speed, kind, olds, news, budgetMs));
				}
				controls[i] = { control: describeTarget(step.target), step: describeStep(step), kind, speeds: timings };
			}
		}),
	);
	const measured = controls.filter(Boolean);
	await addVariance(measured, steps, all, pair, budgetMs);
	await confirmBudget(measured, steps, all, pair, budgetMs);
	await confirmSlower(measured, steps, all, pair);
	return measured;
}

function pairFor(browser: Browser, envs: { readonly old: SideEnv; readonly new: SideEnv }, route: string, networksOf: (speed: Speed) => { readonly old: TimedNetwork; readonly new: TimedNetwork }) {
	return async (speed: Speed, step: Step) => {
		const networks = networksOf(speed);
		return { o: await measureOnce(browser, envs.old, route, speed, step, undefined, networks.old), n: await measureOnce(browser, envs.new, route, speed, step, undefined, networks.new) };
	};
}

// The slowest control at each speed is measured twice even when it passed, so the report states how much runs vary.
async function addVariance(controls: ControlTiming[], steps: readonly { step: Step }[], all: readonly Speed[], pair: Pair, budgetMs: number): Promise<void> {
	for (const speed of all) {
		let worst = -1;
		controls.forEach((c, i) => {
			const t = c.speeds.find((x) => x.speed === speed.name)!;
			const w = worst >= 0 ? controls[worst]!.speeds.find((x) => x.speed === speed.name)! : undefined;
			if ((t.newMs ?? -1) > (w?.newMs ?? -1)) worst = i;
		});
		if (worst < 0 || controls[worst]!.speeds.find((x) => x.speed === speed.name)!.new.length > 1) continue;
		const c = controls[worst]!;
		const at = c.speeds.findIndex((x) => x.speed === speed.name);
		const t = c.speeds[at]!;
		const again = await pair(speed, steps[worst]!.step);
		const olds = [...t.old, again.o];
		const news = [...t.new, again.n];
		const speedsCopy = [...c.speeds];
		speedsCopy[at] = speedTiming(speed, c.kind, olds, news, budgetMs);
		controls[worst] = { ...c, speeds: speedsCopy };
	}
}

// A first reading within a quarter under the budget is timed as one over it: on the 2026-12-07 runs one phone-speed run lay
// from 13% under to 38% over the middle of ten runs of the same control (checkbox "Same as shipping address": 144 to 227 ms,
// middle 165 ms), so a control whose runs sit at 210 ms can show 180 ms in the one or two runs that pick it.
const BUDGET_NEAR = 0.75;

/**
 * Whether a budget verdict sits near the line, where five pairs leave it to chance: the new page's middle run within a
 * quarter of the budget (150 to 250 ms at 200) and the old page's at most the budget (past it the port is held to the old
 * page, not to the budget). The label page's combobox "Month", new about 230 ms against old about 200 ms, gave four of five
 * pairs against the port in one check and none in another; chain-of-thought's controls, new 300 to 465 ms, are decided by
 * five, and timing them to fifteen took that route's responsiveness from 763 to 1,105 s to 1,165 to 1,557 s and past its
 * 3,600 s limit once (run 47995107601).
 */
export function nearBudget(olds: readonly number[], news: readonly number[], budgetMs: number): boolean {
	return olds.length > 0 && news.length > 0 && Math.abs(median(news) - budgetMs) <= budgetMs / 4 && median(olds) <= budgetMs;
}

/**
 * A phone-speed first interaction any run of which is over three quarters of the budget, on either side, is timed in turn
 * to five pairs, and while the verdict sits near the budget (nearBudget) on until it is decided at 95% either way
 * (budgetPairs), at least BUDGET_DECIDED_FROM and at most BUDGET_MAX_RUNS pairs.
 */
export async function confirmBudget(controls: ControlTiming[], steps: readonly { step: Step }[], all: readonly Speed[], pair: Pair, budgetMs: number): Promise<void> {
	const speed = all.find((x) => x.name === 'throttled');
	if (!speed) return;
	const times = (samples: readonly Sample[]) => samples.flatMap((x) => (x.ms !== undefined ? [x.ms] : []));
	const ms = (samples: readonly Sample[]) => samples.map((x) => x.ms);
	for (const [i, c] of controls.entries()) {
		const at = c.speeds.findIndex((x) => x.speed === speed.name);
		const t = c.speeds[at];
		if (c.kind !== 'in-page' || !t || [...t.old, ...t.new].some((x) => x.heldBack) || ![...times(t.old), ...times(t.new)].some((n) => n > budgetMs * BUDGET_NEAR)) continue;
		const olds = [...t.old], news = [...t.new];
		// Five runs a side, as before; more only while the verdict sits near the budget and is not yet decided at 95%.
		const near = () => nearBudget(times(olds), times(news), budgetMs);
		const open = () => times(olds).length < CONFIRM_RUNS || times(news).length < CONFIRM_RUNS || (near() && (times(olds).length < BUDGET_DECIDED_FROM || times(news).length < BUDGET_DECIDED_FROM || budgetPairs(ms(olds), ms(news), budgetMs).decided === 'unsure'));
		for (let tries = 0; open() && times(olds).length < BUDGET_MAX_RUNS && times(news).length < BUDGET_MAX_RUNS && tries < BUDGET_MAX_RUNS * 2; tries++) {
			const again = await pair(speed, steps[i]!.step);
			olds.push(again.o);
			news.push(again.n);
		}
		const speedsCopy = [...c.speeds];
		speedsCopy[at] = speedTiming(speed, c.kind, olds, news, budgetMs);
		controls[i] = { ...c, speeds: speedsCopy };
	}
}

// The slower candidates a route confirms at a time, the largest first, each with old and new runs taken in turn until both have
// this many: five a side let a one-sided test reach the share of 0.05 that five candidates leave the first.
const CONFIRMED = 5;
const CONFIRM_RUNS = 5;
// A candidate whose middle runs lie apart by more than the floor but whose five runs a side do not reach 0.05 on their own is
// timed until it has this many a side. One stalled old run above every new run holds five a side at p = 0.075 however slow
// the new page is, and one set of five old runs in seven holds one (2.9% of runs stall on a shared runner).
const CONFIRM_MORE_RUNS = 10;
const SLOWER = 'slower than the old';

/**
 * A control slower on the new page stands only when its runs say so beyond chance, the route's candidates sharing one
 * significance (Holm), and only by more than the route's own old runs differ: a busy machine slows whichever run it happens to.
 */
async function confirmSlower(controls: ControlTiming[], steps: readonly { step: Step }[], all: readonly Speed[], pair: Pair): Promise<void> {
	const ms = (samples: readonly Sample[], kind: ControlTiming['kind']) => samples.flatMap((x) => (timeOf(kind, x) !== undefined ? [timeOf(kind, x)!] : []));
	// How far the old runs of each control lie apart at each speed, from the controls with enough runs to read it past a
	// stalled one (oldReference): two runs, one of which a stall slowed, would otherwise set the floor for the whole route,
	// and a spread at 4x CPU would hide a slowdown at desktop speed.
	const floors = new Map(
		all.map((speed) => {
			const spreads = controls.flatMap((c) => c.speeds.flatMap((t) => (t.speed === speed.name && ms(t.old, c.kind).length >= ROBUST_RUNS ? [oldReference(ms(t.old, c.kind))!.spread] : []))).sort((a, b) => a - b);
			return [speed.name, spreads.length ? spreads[Math.min(spreads.length - 1, Math.floor(0.95 * spreads.length))]! : 0];
		}),
	);
	const floorAt = (speed: SpeedName) => floors.get(speed) ?? 0;
	const candidates = controls.flatMap((c, i) => c.speeds.flatMap((t, at) => (t.problems.some((x) => x.startsWith(SLOWER)) ? [{ i, at, effect: (t.newMs ?? 0) - (t.oldMs ?? 0), oldMs: t.oldMs ?? 0, floor: floorAt(t.speed) }] : [])));
	const tested = candidates.filter((c) => c.effect > Math.max(SLACK_MS, c.oldMs * SLACK_RATIO, c.floor)).sort((a, b) => b.effect - a.effect);
	const runs: { olds: Sample[]; news: Sample[] }[] = [];
	const floorOf = new Map<Samples, number>();
	const sample = async (k: number): Promise<Samples> => {
		const c = tested[k]!;
		const t = controls[c.i]!.speeds[c.at]!;
		const speed = all.find((x) => x.name === t.speed)!;
		const kind = controls[c.i]!.kind;
		// Judged on runs taken after it was picked, none of the runs that picked it: on identical pages the runs that made a
		// control look slower lean that way, and testing them again counts the same chance twice.
		const olds: Sample[] = [], news: Sample[] = [];
		// A run with no visible result has no time, so runs go on until each side has enough times (directory's "1" in run 41553969320 had two).
		const until = async (count: number) => {
			for (let tries = 0; (ms(olds, kind).length < count || ms(news, kind).length < count) && tries < count * 2; tries++) {
				const again = await pair(speed, steps[c.i]!.step);
				olds.push(again.o);
				news.push(again.n);
			}
		};
		await until(CONFIRM_RUNS);
		const apart = (o: readonly number[], n: readonly number[]) => o.length > 0 && n.length > 0 && median(n) - median(o) > Math.max(SLACK_MS, median(o) * SLACK_RATIO, c.floor);
		if (apart(ms(olds, kind), ms(news, kind)) && mannWhitneyGreater(ms(olds, kind), ms(news, kind)) >= SIGNIFICANCE) await until(CONFIRM_MORE_RUNS);
		runs[k] = { olds, news };
		const samples: Samples = { kind: 'answer', old: ms(olds, kind), next: ms(news, kind) };
		floorOf.set(samples, c.floor);
		return samples;
	};
	const verdicts = await judgeInTurn(tested.length, CONFIRMED, sample, (batch) => judgeTiming(batch, 0, (o, n, samples) => n - o > Math.max(SLACK_MS, o * SLACK_RATIO, floorOf.get(samples) ?? 0)));
	const stands = new Map<string, string>();
	for (const [k, { judged: v, among }] of verdicts.entries()) {
		if (v.stands) stands.set(`${tested[k]!.i}|${tested[k]!.at}`, `; runs again in turn: old ${ms(runs[k]!.olds, controls[tested[k]!.i]!.kind).map(msText).join(', ')}, new ${ms(runs[k]!.news, controls[tested[k]!.i]!.kind).map(msText).join(', ')} (p = ${v.p.toFixed(3)}, under the ${v.alpha.toFixed(4)} its rank among the ${among} judged with it needs; old runs differ by up to ${msText(tested[k]!.floor)} here at this speed)`);
	}
	for (const c of candidates) {
		const t = controls[c.i]!.speeds[c.at]!;
		const k = tested.indexOf(c);
		const note = stands.get(`${c.i}|${c.at}`);
		const problems = note ? t.problems.map((x) => (x.startsWith(SLOWER) ? `${x}${note}` : x)) : t.problems.filter((x) => !x.startsWith(SLOWER));
		const again = runs[k] ? { old: [...t.old, ...runs[k]!.olds], new: [...t.new, ...runs[k]!.news] } : {};
		const speeds = [...controls[c.i]!.speeds];
		speeds[c.at] = { ...t, ...again, problems, ok: problems.length === 0 };
		controls[c.i] = { ...controls[c.i]!, speeds };
	}
}
