import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import type { Browser, CDPSession, Page } from 'playwright';
import { openPage, type SideEnv } from './browser.ts';
import { installParity } from './control-parity-page.ts';
import { loadPage } from './infrastructure.ts';
import { motionEnv } from './motion.ts';
import { markUse, settle, settleCalm, settleDeferred, trackRequests, trackTimers, type Requests } from './settle.ts';
import type { Viewport } from './types.ts';
import { INPUT_VALUES, inputKind, isField, judgeControlParity, keySet, needsAgain, steadyPoints, textStillOff, usedControls, type ControlParityResult, type GridPoint, type Motion, type ParityControl, type ParityPair, type ParityRow, type ParityTrial, type TrialHead, type Use, type WidthRead } from './control-parity-compare.ts';

export interface ControlParityOptions {
	/** Widths whose controls, boxes and hit points are compared; the first is where controls are used. */
	readonly widths?: readonly number[];
	/** Widths each pop-up's place against its trigger is compared at. */
	readonly anchorWidths?: readonly number[];
	/** A second engine the pop-up places are compared in too. */
	readonly webkit?: Browser;
	/** Film opening and closing pop-ups (Chromium only). */
	readonly film?: boolean;
	readonly maxUses?: number;
	readonly maxKeys?: number;
	readonly maxInputs?: number;
	/** Pixels a control's or its container's box may differ by. */
	readonly boxTolerance?: number;
	readonly settleMs?: number;
	/** How long the uses, keys and typed values may take on one route before the rest are left out. */
	readonly budgetMs?: number;
	/** Runs around each use, from the input to its settling (the busy-CPU lane keeps the machine busy there). */
	readonly during?: <T>(work: () => Promise<T>) => Promise<T>;
	/** Only the uses, keys and typed values: the original's controls are listed at the first width and nothing is compared across widths. */
	readonly usesOnly?: boolean;
}

type Sides = { readonly old: SideEnv; readonly new: SideEnv };
const SCROLL_SETTLE_MS = 500;
type Name = 'old' | 'new';

const parity = <T>(page: Page, fn: string, arg?: unknown): Promise<T> =>
	page.evaluate(([f, a]) => (globalThis as unknown as { __markless_migrate_parity__: Record<string, (x: unknown) => unknown> }).__markless_migrate_parity__[f as string]!(a), [fn, arg] as const) as Promise<T>;

interface Open {
	readonly page: Page;
	readonly requests: Requests;
	readonly errors: string[];
	readonly cdp?: CDPSession;
	readonly close: () => Promise<void>;
}

async function open(browser: Browser, env: SideEnv, viewport: Viewport, route: string, settleMs: number, cdp = false): Promise<Open> {
	const { context, page } = await openPage(browser, env, viewport, { sameOriginOnly: true });
	await context.addInitScript(trackTimers);
	const requests = trackRequests(page);
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(String(e.message ?? e).split('\n')[0]!.slice(0, 160)));
	page.on('dialog', (d) => void d.dismiss().catch(() => {}));
	try {
		await loadPage(page, new URL(route, env.origin).href);
		// A slow live answer (a directory's health JSON) can still change the layout: wait for the network to rest.
		await requests.quiet(200, 15_000);
		await markUse(page, Math.min(settleMs, 300));
		await settle(page, requests, Math.min(settleMs, 300));
		// What the page put off at load lands before any use, not in it.
		await settleDeferred(page, requests);
		await settleScroll(page);
		await page.evaluate(installParity);
	} catch (error) {
		await context.close().catch(() => {});
		throw error;
	}
	return { page, requests, errors, ...(cdp ? { cdp: await context.newCDPSession(page) } : {}), close: () => context.close() };
}

/** A page scrolls some of its parts after load (a sidebar to its active link): it is read once every scroll position holds. */
async function settleScroll(page: Page): Promise<void> {
	const read = () => page.evaluate(() => [scrollY, ...[...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollTop)].join(',')).catch(() => '');
	let last = await read();
	for (let waited = 0; waited < 3000; waited += 120) {
		await page.waitForTimeout(120);
		const now = await read();
		if (now === last) return;
		last = now;
	}
}

const viewportAt = (base: Viewport, width: number): Viewport => (width < 600 ? { name: `${width}`, width, height: 844, isMobile: true } : { name: `${width}`, width, height: base.height, isMobile: false });

/** Every frame the compositor paints while `run` runs and until frames stop coming (a screencast sends a frame only when the picture changed). */
async function filmed<T>(cdp: CDPSession, run: () => Promise<T>): Promise<{ result: T; motion: Motion }> {
	const frames: { t: number; data: string }[] = [];
	const onFrame = (f: { data: string; metadata: { timestamp?: number }; sessionId: number }) => {
		frames.push({ t: (f.metadata.timestamp ?? Date.now() / 1000) * 1000, data: f.data });
		void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
	};
	cdp.on('Page.screencastFrame', onFrame);
	await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 480, maxHeight: 340, everyNthFrame: 1 });
	await new Promise((done) => setTimeout(done, 120));
	const base = frames.length;
	const result = await run();
	let last = frames.length;
	for (let waited = 0; waited < 3000; waited += 250) {
		await new Promise((done) => setTimeout(done, 250));
		if (frames.length === last && waited >= 500) break;
		last = frames.length;
	}
	await cdp.send('Page.stopScreencast').catch(() => {});
	cdp.off('Page.screencastFrame', onFrame);
	return { result, motion: motionOf(frames.slice(Math.max(0, base - 1))) };
}

/** The distinct pictures a filmed use painted, how long they ran and their cadence (the gaps between changes). */
export function motionOf(frames: readonly { t: number; data: string }[]): Motion {
	const imgs = frames.map((f) => ({ t: f.t, png: PNG.sync.read(Buffer.from(f.data, 'base64')) })).filter((f) => f.png.width);
	if (imgs.length < 2) return { distinct: 0, durationMs: 0, maxGapMs: 0, medianGapMs: 0, frames: imgs.map((f) => f.png) };
	// A fade steps through small colour changes: a low colour threshold counts each step, a few pixels' change is a frame.
	const differs = (a: PNG, b: PNG) => (a.width === b.width && a.height === b.height ? pixelmatch(a.data, b.data, null, a.width, a.height, { threshold: 0.02 }) > Math.max(8, a.width * a.height * 0.0001) : true);
	const distinct = [imgs[0]!];
	for (const f of imgs.slice(1)) if (differs(distinct.at(-1)!.png, f.png)) distinct.push(f);
	const changes = distinct.slice(1);
	const gaps = changes.slice(1).map((f, i) => f.t - changes[i]!.t).sort((a, b) => a - b);
	return { distinct: changes.length, durationMs: changes.length ? Math.round(distinct.at(-1)!.t - changes[0]!.t) : 0, maxGapMs: gaps.length ? Math.round(gaps.at(-1)!) : 0, medianGapMs: gaps.length ? Math.round(gaps[gaps.length >> 1]!) : 0, frames: distinct.map((f) => f.png) };
}


/** What one width showed one side: its controls, and what a click at each point of its grid reaches. */
export interface WidthHalf {
	readonly list: readonly ParityControl[];
	readonly grid: readonly GridPoint[];
}

/** What the old half of control parity depends on besides the old site: a half recorded under other settings is not read. */
export interface ParitySettings {
	readonly viewport: Viewport;
	readonly widths: readonly number[];
	readonly anchorWidths: readonly number[];
	readonly tolerance: number;
	readonly settleMs: number;
	readonly maxUses: number;
	readonly maxKeys: number;
	readonly maxInputs: number;
	readonly usesOnly: boolean;
}

export function paritySettings(viewport: Viewport, options: ControlParityOptions): ParitySettings {
	return { viewport, widths: options.widths ?? [viewport.width, 1440, 390], anchorWidths: options.anchorWidths ?? [viewport.width, 1440], tolerance: options.boxTolerance ?? 2, settleMs: options.settleMs ?? 600, maxUses: options.maxUses ?? 6, maxKeys: options.maxKeys ?? 8, maxInputs: options.maxInputs ?? 6, usesOnly: Boolean(options.usesOnly) };
}

/**
 * The original's half of control parity, observed on the old site alone: each width read twice, and every use of an
 * original control the check can ask for, its second use too (a check takes one only where its first pair differs).
 */
export interface ParityOriginal {
	readonly settings: ParitySettings;
	/** The loops held on every old page it opened. */
	readonly skipTimers: readonly string[];
	/** The engines whose pop-up places it holds. */
	readonly engines: readonly string[];
	readonly reads: readonly { readonly width: number; readonly a: WidthHalf; readonly b: WidthHalf }[];
	/** Each use by its useKey. */
	readonly uses: Readonly<Record<string, Use>>;
}

/** Where control parity's old half comes from: the original observed now, or its half recorded once. */
export interface OldHalf {
	read(width: number, sample: 0 | 1, observe: () => Promise<WidthHalf>): Promise<WidthHalf>;
	use(key: string, engine: string, observe: () => Promise<Use>): Promise<Use>;
}

/** How often the original is asked again before a text a field ends as on the port alone is a difference. */
const MORE_USES = 6;

const LIVE: OldHalf = { read: (_width, _sample, observe) => observe(), use: (_key, _engine, observe) => observe() };

/** A use's identity: its trial (the `occurrence`-th alike in the order trials run), the first or second pair, and whether it waited for calm. */
export function useKey(trial: TrialHead, occurrence: number, n: 0 | 1, calm: boolean): string {
	const what = trial.phase === 'use' ? (trial.film ? 'filmed' : 'plain') : trial.phase === 'anchor' ? `${trial.engine} ${trial.width}` : trial.phase === 'key' ? trial.keys.join(' ') : trial.value;
	return [trial.phase, trial.control.key, what, occurrence, n, calm ? 'calm' : ''].join('\u0000');
}

export const engineOf = (trial: TrialHead): string => (trial.phase === 'anchor' ? trial.engine : 'Chromium');

/** Each alike trial's place among those before it: two trials of one control read the same use only if they are one trial. */
function occurrences(): (trial: TrialHead) => number {
	const seen = new Map<string, number>();
	return (trial) => {
		const base = useKey(trial, 0, 0, false);
		const n = seen.get(base) ?? 0;
		seen.set(base, n + 1);
		return n;
	};
}

/** The controls clicked, pop-up triggers first: their place, their motion and what a click on them reaches. */
const usesPlan = (controls: readonly ParityControl[], maxUses: number): ParityControl[] => [...controls.filter((c) => c.popup && !c.layout), ...controls.filter((c) => !c.popup && !c.layout && !isField(c)), ...controls.filter((c) => c.popup && c.layout)].slice(0, maxUses);

/** Keys: one control of each kind, given each key of its set, in the order they are tried. */
function* keysPlan(controls: readonly ParityControl[]): Generator<{ control: ParityControl; keys: readonly string[] }> {
	const kinds = new Set<string>();
	const rank = (c: ParityControl) => (c.layout ? 2 : c.role === 'link' ? 1 : 0);
	for (const control of [...controls].sort((a, b) => rank(a) - rank(b))) {
		if (kinds.has(control.template)) continue;
		kinds.add(control.template);
		for (const keys of keySet(control).slice(0, 4)) yield { control, keys };
	}
}

/** Fields: realistic values for each kind of field, in the order they are typed. */
function* inputsPlan(controls: readonly ParityControl[]): Generator<{ control: ParityControl; value: string }> {
	const fieldKinds = new Map<string, number>();
	for (const control of controls.filter((c) => !c.layout && isField(c))) {
		const kind = inputKind(control);
		const seen = (fieldKinds.get(`${control.template}|${kind}`) ?? 0) + 1;
		fieldKinds.set(`${control.template}|${kind}`, seen);
		if (seen > (kind === 'text' ? 1 : 3)) continue;
		for (const value of INPUT_VALUES[kind]) yield { control, value };
	}
}

/** Where each pop-up's place is compared: the other widths in Chromium, and every width in WebKit. */
const enginesPlan = (browser: Browser, settings: ParitySettings, webkit?: Browser) => [{ name: 'Chromium', browser, widths: settings.anchorWidths.filter((w) => w !== settings.widths[0]) }, ...(webkit ? [{ name: 'WebKit', browser: webkit, widths: settings.anchorWidths }] : [])];

/** The page work of control parity on one route: a width's controls read on one side, and one use of a control on one side. */
function parityPages(browser: Browser, route: string, settings: ParitySettings, options: ControlParityOptions) {
	const { settleMs } = settings;
	const at = (width: number) => viewportAt(settings.viewport, width);
	// What one width shows one side; the page stays open for a grid read against it.
	const read = async (env: SideEnv, width: number): Promise<WidthHalf & { page: Open }> => {
		const o = await open(browser, env, at(width), route, settleMs);
		try {
			// Where a page leaves its inner scrollers (a sidebar centred on its link while the page streams) varies by load.
			await o.page.evaluate(() => {
				for (const e of document.querySelectorAll('*')) if (e !== document.scrollingElement && e.scrollTop && e.scrollHeight > e.clientHeight + 1) e.scrollTop = 0;
			});
			const list = await parity<ParityControl[]>(o.page, 'controls');
			const grid = await parity<GridPoint[]>(o.page, 'grid', null);
			return { list, grid, page: o };
		} catch (error) {
			await o.close();
			throw error;
		}
	};
	const readClosed = async (env: SideEnv, width: number): Promise<WidthHalf> => {
		const r = await read(env, width);
		await r.page.close();
		return { list: r.list, grid: r.grid };
	};

	// One use of a control on one side, from a fresh load; `calm` waits for the page to stop changing first.
	const use = async (side: SideEnv, control: ParityControl, act: (page: Page) => Promise<void>, width: number, how: { browser?: Browser; film?: boolean; field?: string; calm?: boolean } = {}): Promise<Use> => {
		const env = how.film ? motionEnv(side, false) : side;
		const o = await open(how.browser ?? browser, env, at(width), route, settleMs, Boolean(how.film));
		try {
			if (how.calm) await settleCalm(o.page);
			await markUse(o.page, SCROLL_SETTLE_MS);
			if (!(await parity<boolean>(o.page, 'mark', control.key))) return { missing: 'not on the page' };
			await settle(o.page, o.requests, SCROLL_SETTLE_MS);
			const armed = await parity<{ hits: string[] } | null>(o.page, 'arm');
			if (!armed) return { missing: 'not on the page' };
			const before = o.errors.length;
			let motion: Motion | undefined;
			await (options.during ?? ((work) => work()))(async () => {
				await markUse(o.page, settleMs);
				if (how.film && o.cdp) motion = (await filmed(o.cdp, () => act(o.page))).motion;
				else await act(o.page);
				await settle(o.page, o.requests, settleMs);
			});
			// Where a pop-up opens is read where it settles, not mid-slide; its motion is compared on its own.
			await parity(o.page, 'settle').catch(() => {});
			const read = await parity<Use>(o.page, 'read').catch(() => undefined);
			const u = new URL(o.page.url());
			const r: Use = read ?? { affected: [], url: u.pathname + u.search !== route ? u.pathname + u.search : '' };
			let field: Use['field'], shown: string | undefined, close: Use['close'];
			if (how.field !== undefined && read) {
				field = await parity<Use['field']>(o.page, 'field');
				// What a pop-up the field drives shows for the value: ArrowDown in the field, else the button beside it.
				await o.page.locator('[data-markless-migrate-parity]').first().focus({ timeout: 2000 }).catch(() => {});
				await markUse(o.page, 500);
				await o.page.keyboard.press('ArrowDown').catch(() => {});
				await settle(o.page, o.requests, 500);
				shown = await parity<string>(o.page, 'popupSummary').catch(() => '');
				if (!shown && (await parity<boolean>(o.page, 'markBeside').catch(() => false))) {
					await markUse(o.page, 600);
					await o.page.locator('[data-markless-migrate-parity-beside]').first().click({ timeout: 2000 }).catch(() => {});
					await settle(o.page, o.requests, 600);
					shown = await parity<string>(o.page, 'popupSummary').catch(() => '');
				}
			}
			if (how.film && o.cdp && r.popupRole) {
				await markUse(o.page, settleMs);
				const shot = await filmed(o.cdp, () => o.page.keyboard.press('Escape'));
				await settle(o.page, o.requests, settleMs);
				close = { motion: shot.motion, still: await parity<boolean>(o.page, 'stillOpen').catch(() => false) };
			}
			return { ...r, hits: armed.hits, errors: o.errors.slice(before), ...(motion ? { motion } : {}), ...(field ? { field } : {}), ...(shown !== undefined ? { shown } : {}), ...(close ? { close } : {}) };
		} catch (error) {
			return { missing: (error as Error).message.split('\n')[0]!.slice(0, 160) };
		} finally {
			await o.close();
		}
	};

	const click = (page: Page) => page.locator('[data-markless-migrate-parity]').first().click({ timeout: 3000 });
	const press = (keys: readonly string[]) => async (page: Page) => {
		await page.locator('[data-markless-migrate-parity]').first().focus({ timeout: 3000 });
		for (const k of keys) {
			await markUse(page, 150);
			await page.keyboard.press(k);
			await settle(page, undefined, 150);
		}
	};
	const type = (control: ParityControl, value: string) => async (page: Page) => {
		const field = page.locator('[data-markless-migrate-parity]').first();
		await field.click({ timeout: 3000 });
		if (control.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) await field.fill(value, { timeout: 3000 });
		else {
			await page.keyboard.press('ControlOrMeta+A');
			await page.keyboard.press('Backspace');
			await page.keyboard.type(value, { delay: 15 });
		}
		await page.keyboard.press('Enter');
		await settle(page, undefined, 200);
		await markUse(page, settleMs);
		await parity(page, 'blur').catch(() => {});
	};
	/** One side's use of a trial's control: a click, keys or a typed value, at its width, in its engine, filmed or not. */
	const trialUse = (side: SideEnv, trial: TrialHead, engine: Browser, calm: boolean): Promise<Use> => {
		if (trial.phase === 'use') return use(side, trial.control, click, settings.widths[0]!, { film: trial.film, calm });
		if (trial.phase === 'anchor') return use(side, trial.control, click, trial.width, { browser: engine, calm });
		if (trial.phase === 'key') return use(side, trial.control, press(trial.keys), settings.widths[0]!, { calm });
		return use(side, trial.control, type(trial.control, trial.value), settings.widths[0]!, { field: trial.value, calm });
	};
	return { read, readClosed, trialUse };
}

/**
 * Old against new, for the controls of one route: which controls each width shows and the boxes of them and their
 * containers, what a click reaches over each control and each region, where each pop-up opens against its trigger at
 * each width (and in WebKit), how it opens and closes frame by frame, what a standard set of keys does from each kind of
 * control, and how each field takes realistic values; judged by control-parity-compare.ts.
 */
export async function checkControlParity(browser: Browser, sides: Sides, route: string, viewport: Viewport, options: ControlParityOptions = {}): Promise<ControlParityResult> {
	return judgeControlParity(route, await observeControlParity(browser, sides, route, viewport, options));
}

/**
 * Reads each width's controls and uses the original's controls on both sides, once more where the first pair differs.
 * The old half is observed now, or read from `old` (the original's recorded half) where it holds it.
 */
export async function observeControlParity(browser: Browser, sides: Sides, route: string, viewport: Viewport, options: ControlParityOptions = {}, old: OldHalf = LIVE): Promise<ParityRow> {
	const started = Date.now();
	const settings = paritySettings(viewport, options);
	const { widths, tolerance, usesOnly } = settings;
	const pages = parityPages(browser, route, settings, options);
	const reads: WidthRead[] = [];

	// What each width shows, read twice on the original so only what holds still there is compared.
	for (const width of widths) {
		const a = await old.read(width, 0, () => pages.readClosed(sides.old, width));
		if (usesOnly) {
			reads.push({ width, a: { list: a.list, grid: a.grid } });
			break;
		}
		const b = await old.read(width, 1, () => pages.readClosed(sides.old, width));
		const n = await pages.read(sides.new, width);
		const portGrid = await parity<GridPoint[]>(n.page.page, 'grid', steadyPoints(a.grid, b.grid)).catch(() => [] as GridPoint[]);
		await n.page.close();
		reads.push({ width, a: { list: a.list, grid: a.grid }, b: { list: b.list, grid: b.grid }, n: { list: n.list }, portGrid });
	}
	const controls = usedControls(reads[0]!, usesOnly);

	const trials: ParityTrial[] = [];
	const occurrence = occurrences();
	const steadyFields = new Set<string>();
	// The old side first, then the port unless the original lacks the control; a second pair when the first differs.
	const tryPair = async (trial: TrialHead, engine: Browser = browser): Promise<ParityPair> => {
		const k = occurrence(trial);
		const pairOf = async (n: 0 | 1, calm: boolean): Promise<ParityPair> => {
			const o = await old.use(useKey(trial, k, n, calm), engineOf(trial), () => pages.trialUse(sides.old, trial, engine, calm));
			return { old: o, port: o.missing ? o : await pages.trialUse(sides.new, trial, engine, calm) };
		};
		const first = await pairOf(0, false);
		const { again, calm } = needsAgain(trial, first, route);
		const second = again ? await pairOf(1, calm) : undefined;
		// The original, live, until it ends the field as the port does or has not in MORE_USES: a field that held still then is not asked again for its other values.
		const more: Use[] = [];
		if (trial.phase === 'input' && second && !steadyFields.has(trial.control.key)) {
			while (more.length < MORE_USES && textStillOff(first, second, more)) more.push(await pages.trialUse(sides.old, trial, engine, calm));
			if (textStillOff(first, second, more)) steadyFields.add(trial.control.key);
		}
		trials.push({ ...trial, first, ...(second ? { second } : {}), ...(more.length ? { more } : {}) } as ParityTrial);
		return first;
	};

	const budget = started + (options.budgetMs ?? 150_000);
	const spent = () => Date.now() > budget;
	const popups: ParityControl[] = [];
	const filmedTemplates = new Set<string>();
	for (const control of usesPlan(controls, settings.maxUses)) {
		const film = Boolean(options.film) && !filmedTemplates.has(control.template) && control.popup;
		if (spent()) {
			trials.push({ phase: 'use', control, film, leftOut: true });
			continue;
		}
		const first = await tryPair({ phase: 'use', control, film });
		if (first.old.missing || first.port.missing) continue;
		if (first.old.popupRole) popups.push(control);
		if (film) filmedTemplates.add(control.template);
	}

	// Where each pop-up opens at the other widths, and in WebKit at every width.
	for (const engine of enginesPlan(browser, settings, options.webkit)) {
		for (const width of engine.widths) {
			for (const control of popups.slice(0, 3)) {
				if (spent()) {
					trials.push({ phase: 'anchor', engine: engine.name, width, control, leftOut: true });
					continue;
				}
				await tryPair({ phase: 'anchor', engine: engine.name, width, control }, engine.browser);
			}
		}
	}

	// Keys: one control of each kind, focused on a fresh load, given each key of its set.
	let keyTrials = 0;
	for (const { control, keys } of keysPlan(controls)) {
		if (keyTrials >= settings.maxKeys) break;
		if (spent()) {
			trials.push({ phase: 'key', control, keys, leftOut: true });
			continue;
		}
		keyTrials++;
		await tryPair({ phase: 'key', control, keys });
	}

	// Fields: realistic values typed, then Enter and a blur.
	let inputTrials = 0;
	for (const { control, value } of inputsPlan(controls)) {
		if (inputTrials >= settings.maxInputs) break;
		if (spent()) {
			trials.push({ phase: 'input', control, value, leftOut: true });
			continue;
		}
		inputTrials++;
		await tryPair({ phase: 'input', control, value });
	}
	return { widths, tolerance, usesOnly, reads, trials, ms: Date.now() - started };
}

/**
 * The original's half of control parity, on the old site alone: each width read twice, every control a check can click
 * (a pop-up trigger filmed and not, as a check films it or not), every pop-up's place at the other widths, and every key and
 * typed value, each with its second use. A check asks a second use only where its first pair differs, which turns on the
 * port, so it is always taken here; a pop-up's place is taken for every trigger whose use opened one, a superset of the
 * three a check compares. No budget: what a check's budget leaves out turns on its own time, so every use it could reach is
 * here.
 */
export async function observeOldParity(browser: Browser, env: SideEnv, route: string, viewport: Viewport, options: ControlParityOptions = {}): Promise<ParityOriginal> {
	const settings = paritySettings(viewport, { ...options, usesOnly: false });
	const pages = parityPages(browser, route, settings, options);
	const reads: { width: number; a: WidthHalf; b: WidthHalf }[] = [];
	for (const width of settings.widths) reads.push({ width, a: await pages.readClosed(env, width), b: await pages.readClosed(env, width) });
	const controls = usedControls(reads[0]!, false);
	const uses: Record<string, Use> = {};
	const occurrence = occurrences();
	// Every use a check can ask of this trial: its first, and its second, calm or (for a filmed difference in motion alone) not.
	const recorded = async (trial: TrialHead, engine: Browser = browser): Promise<Use> => {
		const k = occurrence(trial);
		const take = async (n: 0 | 1, calm: boolean) => (uses[useKey(trial, k, n, calm)] = await pages.trialUse(env, trial, engine, calm));
		const first = await take(0, false);
		const leaves = trial.phase === 'key' && first.url && first.url.split('?')[0] !== route.split('?')[0];
		if (trial.phase === 'anchor' ? first.anchor : !first.missing && !leaves) await take(1, true);
		if (trial.phase === 'use' && trial.film && (first.motion || first.close?.motion)) await take(1, false);
		return first;
	};
	const popups: ParityControl[] = [];
	for (const control of usesPlan(controls, settings.maxUses)) {
		let opens = false;
		for (const film of control.popup ? [false, true] : [false]) {
			const first = await recorded({ phase: 'use', control, film });
			if (!first.missing && first.popupRole) opens = true;
		}
		if (opens) popups.push(control);
	}
	for (const engine of enginesPlan(browser, settings, options.webkit)) for (const width of engine.widths) for (const control of popups) await recorded({ phase: 'anchor', engine: engine.name, width, control }, engine.browser);
	let keyTrials = 0;
	for (const { control, keys } of keysPlan(controls)) {
		if (keyTrials++ >= settings.maxKeys) break;
		await recorded({ phase: 'key', control, keys });
	}
	let inputTrials = 0;
	for (const { control, value } of inputsPlan(controls)) {
		if (inputTrials++ >= settings.maxInputs) break;
		await recorded({ phase: 'input', control, value });
	}
	return { settings, skipTimers: [...(env.skipTimers ?? [])].sort(), engines: enginesPlan(browser, settings, options.webkit).map((e) => e.name), reads, uses };
}
