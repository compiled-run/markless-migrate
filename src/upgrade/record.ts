import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright';
import { PNG } from 'pngjs';
import { axe } from '../check/a11y.ts';
import { LAUNCH } from '../check/browser.ts';
import { clickOnce } from '../check/click.ts';
import { markHandlers } from '../check/handlers.ts';
import { consoleErrorText, pool, stepDiff } from '../check/journeys.ts';
import type { Box } from '../check/types.ts';
import { changedRegions } from '../check/visual.ts';
import { activeFocus, findControls, focusables, hookSounds, MARK, readScope, removeEdges, soundsSince, soundsSoFar, watchScope, type FoundControl } from './record-page.ts';
import { compareRecords, recordMarkdown } from './record-report.ts';

export const RECORD_DIR = 'record';

export interface RecordOptions {
	readonly origin: string;
	readonly routes: readonly string[];
	/** The only regions the run touches: each match is reported on its own, and nothing outside them is clicked, hovered, focused or typed into. */
	readonly scopes: readonly string[];
	/** Regions inside a scope whose controls are left alone (embedded code editors). */
	readonly leave: readonly string[];
	/** Where records go: `<dir>/<route>/record.json`. */
	readonly dir: string;
	/** A kept record directory (or a parent holding `<route>/record.json`) to compare against. */
	readonly against?: string;
	/** Seconds a route may spend using controls; what is left is listed as not used. */
	readonly budgetSeconds?: number;
	/** Scopes worked in parallel pages at once. */
	readonly parallel?: number;
	readonly progress?: (line: string) => void;
}

export type FlagKind = 'dead' | 'number-only' | 'label-mismatch' | 'first-press-lost' | 'stuck' | 'silent' | 'console-error' | 'failed-request' | 'touch-dead' | 'tab-trap' | 'not-used' | 'not-recorded' | 'unreachable';

export interface Flag {
	readonly kind: FlagKind;
	readonly detail: string;
}

export interface Use {
	readonly how: string;
	/** Something visibly changed (picture outside text, text, or accessibility tree) by the 300 ms frame. */
	readonly by300: boolean;
	/** ... by the last frame, at about 2 s. */
	readonly by2s: boolean;
	/** The first frame (ms after the input began) that showed a change. */
	readonly firstMs?: number;
	/** The picture changed outside the text that changed (and outside a slider's own track). */
	readonly picture: boolean;
	/** Share of the scope's area whose pixels changed, at the frame that changed most. */
	readonly area: number;
	/** The picture kept changing between frames after the first change: an animation a second press can land in. */
	readonly animates?: boolean;
	readonly text: { readonly added: readonly string[]; readonly removed: readonly string[] };
	readonly tree: { readonly added: readonly string[]; readonly removed: readonly string[] };
	readonly sounds: readonly string[];
	readonly requested: readonly string[];
	readonly errors: readonly string[];
	readonly failed: readonly string[];
	readonly strip?: string;
	readonly navigated?: string;
	readonly note?: string;
}

export interface ControlRecord {
	readonly id: string;
	readonly kind: FoundControl['kind'];
	readonly role: string;
	readonly name: string;
	readonly cursor: string;
	readonly uses: Use[];
	readonly touch?: Use;
	/** The first use again on a freshly loaded page, when nothing answered during exploring. */
	readonly fresh?: Use;
	flags: Flag[];
}

export interface ScopeRecord {
	readonly selector: string;
	readonly index: number;
	readonly label: string;
	readonly controls: ControlRecord[];
	readonly rest: { readonly light1280?: string; readonly dark1280?: string; readonly light390?: string; readonly dark390?: string };
	/** Share of the scope that moves on its own at rest (masked out of every comparison). */
	readonly ambient: number;
	readonly ambientBoxes: readonly Box[];
	readonly axe: readonly { readonly id: string; readonly impact: string; readonly help: string; readonly count: number; readonly targets: readonly string[] }[];
	readonly tabOrder: readonly string[];
	readonly traps: readonly string[];
	readonly flags: Flag[];
	/** What happened to the run itself (a dev server that dropped a connection), not to the page. */
	readonly notes?: readonly string[];
	/** Pages the scope's controls were shared across, when more than one. */
	readonly pages?: number;
	readonly ms: Record<string, number>;
}

export interface RouteRecord {
	readonly route: string;
	readonly origin: string;
	readonly at: string;
	readonly scopes: ScopeRecord[];
	readonly loadErrors: readonly string[];
	/** Wall time of each phase: the slowest scope's, as scopes run side by side. */
	readonly profile: Record<string, number>;
	readonly totalMs: number;
	readonly against?: { readonly dir: string; readonly differences: readonly string[] };
}

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };
const FULL = [100, 300, 1000, 2000];
const QUICK = [100, 300, 700];
const HOLD = [300, 800, 1300, 2000];
/** Controls one page uses, so a scope with many (a keypad) is shared across pages working side by side. */
const CONTROLS_PER_PAGE = 3;
const MIDWAY = 'press again mid-animation (150 ms)';
const HOVER_SETTLE_MS = 120;
const MOTION_VERB = /\b(shake|shakes|spin|spins|drop|drops|water|waters|strike|throw|roll|flip|rotate|turn|move|drag|swing|bounce|slide|pour|grow|shoot|shooting|fly|fall|jump|wave|blow|push|pull|open|close|light|flare|hold|switch|drift|launch|toss|kick|wind|stir|sprinkle|plant|pop|burst)\b/i;
const AUDIO = /\/sounds\/|\.(mp3|ogg|wav|m4a|aac|opus|webm|flac)(\?|$)/i;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, Math.max(0, ms)));

export function routeFolder(route: string): string {
	const path = route.split(/[?#]/)[0] ?? '/';
	const parts = path.split('/').filter(Boolean).map((p) => p.replace(/[^a-z0-9._-]+/gi, '_'));
	return parts.length ? parts.join('/') : 'index';
}

interface Watched {
	readonly page: Page;
	readonly errors: { at: number; text: string }[];
	readonly failed: { at: number; text: string }[];
	readonly requested: { at: number; url: string }[];
	/** When the page loaded a document: a control that submits a form or follows a link reloads it. */
	readonly loads: number[];
	/** Moments the app's own server refused or dropped a connection: the server's trouble, not the page's. */
	readonly outages: number[];
}

const OUTAGE = /ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET|ERR_EMPTY_RESPONSE|WebSocket connection to .* failed/;
export const SERVER_DOWN = 'the server stopped answering during this use, so it is not judged';

async function openScopePage(browser: Browser, origin: string, route: string, size: { width: number; height: number }, touch = false): Promise<{ context: BrowserContext; watched: Watched }> {
	const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, ...(touch ? { hasTouch: true, isMobile: true } : {}), reducedMotion: 'no-preference', colorScheme: 'light' });
	await context.addInitScript(hookSounds);
	const page = await context.newPage();
	const watched: Watched = { page, errors: [], failed: [], requested: [], loads: [], outages: [] };
	page.on('domcontentloaded', () => watched.loads.push(Date.now()));
	// A dev server reloads every open page when a file it cannot hot-swap changes: that reload is the server's, not an answer to a control.
	const cdp = await context.newCDPSession(page);
	await cdp.send('Page.enable');
	cdp.on('Page.frameRequestedNavigation', (e) => {
		if (e.reason === 'reload') watched.outages.push(Date.now());
	});
	page.on('console', (m) => m.type() === 'error' && (OUTAGE.test(m.text()) ? watched.outages.push(Date.now()) : watched.errors.push({ at: Date.now(), text: consoleErrorText(m.text(), [origin]) })));
	page.on('pageerror', (e) => watched.errors.push({ at: Date.now(), text: consoleErrorText(`${e.name}: ${e.message}`, [origin]) }));
	page.on('requestfailed', (r) => (r.isNavigationRequest() && /ERR_ABORTED/.test(r.failure()?.errorText ?? '') ? undefined : OUTAGE.test(r.failure()?.errorText ?? '') && r.url().startsWith(origin) ? watched.outages.push(Date.now()) : watched.failed.push({ at: Date.now(), text: `${r.method()} ${r.url().replace(origin, '')} (${r.failure()?.errorText ?? 'failed'})` })));
	page.on('response', (r) => r.status() >= 400 && watched.failed.push({ at: Date.now(), text: `${r.request().method()} ${r.url().replace(origin, '')} ${r.status()}` }));
	page.on('request', (r) => AUDIO.test(r.url()) && watched.requested.push({ at: Date.now(), url: new URL(r.url()).pathname }));
	await load(page, new URL(route, origin).href);
	await page.waitForLoadState('networkidle', { timeout: 2_500 }).catch(() => {});
	return { context, watched };
}

/** A dev server busy with another client's rebuild may drop one connection; one more try after a second rides it out. */
async function load(page: Page, url: string): Promise<void> {
	await loading.take();
	try {
		await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
	} catch (error) {
		if (!/ERR_EMPTY_RESPONSE|ERR_CONNECTION|ERR_ABORTED/.test((error as Error).message)) throw error;
		await serverBack(new URL(url).origin);
		await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
	} finally {
		loading.give();
	}
}

/** Pages loading at once: a dev server serves each page as hundreds of modules, and many pages loading together stall it. */
const LOADS_AT_ONCE = 3;
const loading = (() => {
	let free = LOADS_AT_ONCE;
	const waiting: (() => void)[] = [];
	return {
		take: () => (free > 0 ? (free--, Promise.resolve()) : new Promise<void>((go) => waiting.push(go))),
		give: () => {
			const next = waiting.shift();
			if (next) next();
			else free++;
		},
	};
})();

async function serverBack(origin: string, limitMs = 15_000): Promise<void> {
	const until = Date.now() + limitMs;
	while (Date.now() < until) {
		const ok = await fetch(origin, { signal: AbortSignal.timeout(3_000) }).then((r) => (r.body?.cancel(), r.status < 500)).catch(() => false);
		if (ok) return;
		await sleep(500);
	}
}

async function shot(scope: Locator): Promise<Buffer> {
	// A page that swaps the scope's node while it settles detaches the one just found; the next try finds the new one.
	for (let tries = 1; ; tries++) {
		try {
			return await scope.screenshot({ animations: 'allow', caret: 'hide', timeout: 5_000, scale: 'css' });
		} catch (error) {
			if (tries >= 3 || !/not attached|detached/i.test((error as Error).message)) throw error;
			await sleep(150);
		}
	}
}

/** Regions of `after` that differ from `before`, outside `exclude`, in scope coordinates. */
function regions(before: Buffer, after: Buffer, exclude: readonly Box[]): Box[] {
	return changedRegions(before, after, exclude);
}

const area = (b: Box) => Math.max(0, b.width) * Math.max(0, b.height);
const overlap = (a: Box, b: Box) => area({ x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), height: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) });
const pad = (b: Box, p: number): Box => ({ x: b.x - p, y: b.y - p, width: b.width + 2 * p, height: b.height + 2 * p });
/** Changed regions that are not mostly the text that changed. */
const beyondText = (changed: readonly Box[], texts: readonly Box[]) => changed.filter((r) => texts.reduce((s, t) => s + overlap(r, pad(t, 8)), 0) < area(r) * 0.6);

function pngSize(buffer: Buffer): { width: number; height: number } {
	return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/** Frames side by side at half size: the use's filmstrip. */
export function filmstrip(frames: readonly Buffer[]): Buffer {
	const pics = frames.map((f) => PNG.sync.read(f));
	const w = Math.max(...pics.map((p) => Math.ceil(p.width / 2)));
	const h = Math.max(...pics.map((p) => Math.ceil(p.height / 2)));
	const gap = 4;
	const out = new PNG({ width: pics.length * w + (pics.length - 1) * gap, height: h });
	out.data.fill(255);
	pics.forEach((p, k) => {
		for (let y = 0; y < Math.ceil(p.height / 2); y++)
			for (let x = 0; x < Math.ceil(p.width / 2); x++) {
				const src = (Math.min(p.height - 1, y * 2) * p.width + Math.min(p.width - 1, x * 2)) * 4;
				const dst = (y * out.width + k * (w + gap) + x) * 4;
				for (let c = 0; c < 4; c++) out.data[dst + c] = p.data[src + c]!;
			}
	});
	return PNG.sync.write(out);
}

interface ScopeCtx {
	readonly selector: string;
	readonly index: number;
	readonly prefix: string;
	readonly leave: readonly string[];
	readonly origin: string;
	readonly route: string;
	readonly out: string;
	readonly deadline: number;
	ambient: Box[];
	readonly spans: { phase: string; from: number; to: number }[];
	/** This page's share of the scope's controls: the k-th of `of` equal slices. */
	readonly part: { readonly k: number; readonly of: number };
	readonly strips: Map<string, Buffer>;
}

const scopeLocator = (page: Page, c: ScopeCtx) => page.locator(c.selector).nth(c.index);
const controlLocator = (page: Page, id: string) => page.locator(`[${MARK}="${id}"]`).first();

async function treeLines(scope: Locator): Promise<string[]> {
	return ((await scope.ariaSnapshot({ timeout: 3_000 }).catch(() => '')) ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
}

async function ownBox(page: Page, c: ScopeCtx, id: string): Promise<Box | undefined> {
	return page
		.evaluate(
			({ selector, index, id, mark }) => {
				const root = document.querySelectorAll(selector)[index]?.getBoundingClientRect();
				const el = document.querySelector(`[${mark}="${id}"]`)?.getBoundingClientRect();
				return root && el ? { x: el.x - root.x, y: el.y - root.y, width: el.width, height: el.height } : undefined;
			},
			{ selector: c.selector, index: c.index, id, mark: MARK },
		)
		.catch(() => undefined);
}

interface Act {
	readonly how: string;
	readonly frames: readonly number[];
	readonly prep?: () => Promise<void>;
	readonly act: () => Promise<void>;
	/** Wait for the whole 2 s even when the quick frames saw nothing. */
	readonly full?: boolean;
	/** Keys pressed on the focused control: the focus ring they bring is its own look. */
	readonly keys?: boolean;
	/** The input finishes before the first frame (a wheel whose page scroll is put back first). */
	readonly before?: boolean;
}

/** One use of a control, watched: frames of the scope at fixed times after the input began, its text, tree, sounds, errors and requests. */
async function watchUseOnce(w: Watched, c: ScopeCtx, control: { id: string; kind: FoundControl['kind']; name: string }, step: Act, stripName: string): Promise<Use> {
	const { page } = w;
	const scope = scopeLocator(page, c);
	const sc = { scope: c.selector, index: c.index };
	await scope.scrollIntoViewIfNeeded({ timeout: 3_000 }).catch(() => {});
	if (!(await controlLocator(page, control.id).count().catch(() => 0))) await retag(page, c, control);
	// The last control's focus ring leaves with its focus: blurred first, so it is not counted as this use's answer.
	await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.()).catch(() => {});
	await step.prep?.();
	if (!(await controlLocator(page, control.id).count().catch(() => 0))) await retag(page, c, control);
	// A slider's thumb, and the focus ring a key press brings to a small control, are no answer. Otherwise what a control draws on itself (a house on a lot) is.
	const own = await ownBox(page, c, control.id);
	const room = await scope.boundingBox({ timeout: 1_000 }).catch(() => null);
	const small = own && room ? area(own) < 0.25 * area(room) : false;
	const exclude = [...c.ambient, ...(own && (control.kind === 'range' || (small && step.keys)) ? [pad(own, 6)] : [])];
	await page.evaluate(watchScope, sc).catch(() => {});
	const before = await shot(scope);
	const beforeText = (await page.evaluate(readScope, sc).catch(() => undefined))?.lines ?? [];
	const beforeTree = await treeLines(scope);
	const startUrl = page.url();
	const sounds0 = await page.evaluate(soundsSoFar).catch(() => 0);
	let actError: string | undefined;
	const acting = step.act().catch((e: Error) => void (actError = e.message.split('\n')[0]));
	if (step.before) await acting;
	const t0 = Date.now();
	const frames: Buffer[] = [];
	let firstMs: number | undefined;
	let by300 = false;
	let picture = false;
	let most = 0;
	let textChanged = false;
	let animates = false;
	const scopeArea = (() => {
		const s = pngSize(before);
		return s.width * s.height || 1;
	})();
	const schedule = [...step.frames];
	if (!step.full && schedule.length < 4) schedule.push(2000);
	for (let k = 0; k < schedule.length; k++) {
		const at = schedule[k]!;
		if (k === 3 && !step.full && firstMs !== undefined) break;
		await sleep(t0 + at - Date.now());
		if (page.url() !== startUrl || w.loads.some((t) => t >= t0)) break;
		const frame = await shot(scope).catch(() => undefined);
		if (!frame) break;
		frames.push(frame);
		const read = await page.evaluate(readScope, sc).catch(() => undefined);
		const changed = regions(before, frame, exclude);
		const outside = beyondText(changed, read?.textBoxes ?? []);
		const lines = read ? stepDiff(beforeText, read.lines) : { added: [], removed: [] };
		const textNow = lines.added.length + lines.removed.length > 0;
		const moved = outside.length > 0;
		most = Math.max(most, changed.reduce((s, r) => s + area(r), 0) / scopeArea);
		if (firstMs !== undefined && frames.length >= 2 && regions(frames.at(-2)!, frame, exclude).length) animates = true;
		if (moved) picture = true;
		if (textNow) textChanged = true;
		if ((moved || textNow) && firstMs === undefined) firstMs = at;
		if (at <= 300 && (moved || textNow)) by300 = true;
	}
	await acting;
	const navigated = w.loads.some((at) => at >= t0) || new URL(page.url()).pathname !== new URL(startUrl).pathname ? page.url() : undefined;
	const after = navigated ? undefined : await page.evaluate(readScope, sc).catch(() => undefined);
	const text = after ? stepDiff(beforeText, after.lines) : { added: [], removed: [] };
	const tree = navigated ? { added: [], removed: [] } : stepDiff(beforeTree, await treeLines(scope));
	const treeChanged = tree.added.length + tree.removed.length > 0;
	if (treeChanged && firstMs === undefined) firstMs = schedule[frames.length - 1] ?? 2000;
	const sounds = await page.evaluate(soundsSince, sounds0).catch(() => [] as string[]);
	const since = <T extends { at: number }>(list: readonly T[]) => list.filter((e) => e.at >= t0);
	if (frames.length) c.strips.set(stripName, filmstrip(frames.length > 4 ? frames.slice(0, 4) : frames));
	const changed = picture || textChanged || treeChanged || text.added.length + text.removed.length > 0;
	return {
		how: step.how,
		by300,
		by2s: changed,
		...(firstMs !== undefined ? { firstMs } : {}),
		picture,
		area: Math.round(most * 1000) / 1000,
		...(animates ? { animates } : {}),
		text,
		tree,
		sounds,
		requested: [...new Set(since(w.requested).map((r) => r.url))],
		errors: [...new Set(since(w.errors).map((e) => e.text))],
		failed: [...new Set(since(w.failed).map((e) => e.text))],
		...(frames.length ? { strip: stripName } : {}),
		...(navigated ? { navigated } : {}),
		...(w.outages.some((at) => at >= t0) ? { note: SERVER_DOWN } : actError ? { note: `the input failed: ${actError}` } : {}),
	};
}

const USE_LIMIT_MS = 12_000;

/** A use that has not finished in USE_LIMIT_MS (a page that stopped answering) is recorded as failed, so one control never holds up the run. */
function watchUse(w: Watched, c: ScopeCtx, control: { id: string; kind: FoundControl['kind']; name: string }, step: Act, stripName: string): Promise<Use> {
	let timer: NodeJS.Timeout | undefined;
	const limit = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`no answer from the page in ${USE_LIMIT_MS / 1000} s`)), USE_LIMIT_MS)));
	return Promise.race([watchUseOnce(w, c, control, step, stripName), limit]).finally(() => clearTimeout(timer));
}

/** A control the page drew again (a re-render replaces the node) loses its mark: it is found again by its kind and name, in the order it had. */
async function retag(page: Page, c: ScopeCtx, control: { id: string; kind: FoundControl['kind']; name: string }): Promise<void> {
	const again = await page.evaluate(findControls, { scope: c.selector, index: c.index, leave: [...c.leave], mark: `${MARK}-again`, prefix: 'x' }).catch(() => [] as FoundControl[]);
	const alike = again.filter((f) => f.kind === control.kind && f.name === control.name);
	const nth = Number(control.id.split('c').at(-1)) - 1;
	const pick = alike.length === 1 ? alike[0] : again[nth]?.name === control.name ? again[nth] : alike[0];
	if (pick) await page.evaluate(({ from, to, mark }) => document.querySelector(`[${mark}-again="${from}"]`)?.setAttribute(mark, to), { from: pick.id, to: control.id, mark: MARK }).catch(() => {});
}

/** One click; a control the page drew again while it waited is found again and clicked once more. */
async function pressOnce(page: Page, c: ScopeCtx, control: { id: string; kind: FoundControl['kind']; name: string }): Promise<void> {
	const target = controlLocator(page, control.id);
	try {
		await clickOnce(target, { timeout: 1_000 });
		return;
	} catch {}
	if (!(await target.count().catch(() => 0))) await retag(page, c, control);
	// Moving, or partly under another part: a person clicks wherever it shows.
	await target.scrollIntoViewIfNeeded({ timeout: 1_000 }).catch(() => {});
	const spot = await target
		.evaluate((el) => {
			const box = el.getBoundingClientRect();
			for (const fy of [0.5, 0.3, 0.7, 0.15, 0.85])
				for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) {
					const x = box.x + box.width * fx;
					const y = box.y + box.height * fy;
					const hit = document.elementFromPoint(x, y);
					if (hit && (hit === el || el.contains(hit))) return { x, y };
				}
			const over = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
			return { covered: over ? over.getAttribute('aria-label') || (over as HTMLElement).innerText?.trim().slice(0, 40) || over.localName : 'nothing' };
		}, undefined, { timeout: 1_000 })
		.catch(() => undefined);
	if (!spot) throw new Error('not on the page');
	if ('covered' in spot) throw new Error(`covered by ${spot.covered}: no point of it takes the pointer`);
	await page.mouse.click(spot.x, spot.y);
}

async function centre(target: Locator): Promise<{ x: number; y: number; width: number; height: number } | undefined> {
	const box = await target.boundingBox({ timeout: 2_000 }).catch(() => null);
	return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height } : undefined;
}

/** The ways a person uses a control of this kind, first the one that counts as its first press. */
function plan(page: Page, c: ScopeCtx, control: FoundControl, bounds: () => Promise<Box | undefined>): Act[] {
	const target = controlLocator(page, control.id);
	const hover = async () => {
		await target.hover({ timeout: 2_000, force: true }).catch(() => {});
		await sleep(HOVER_SETTLE_MS);
	};
	const focus = async () => {
		await target.focus({ timeout: 2_000 }).catch(() => {});
		await sleep(80);
	};
	const key = (how: string, keys: readonly string[]): Act => ({ how, frames: QUICK, keys: true, prep: focus, act: async () => {
		for (const k of keys) {
			await page.keyboard.press(k);
			await sleep(40);
		}
	} });
	const press = (how: string, full = false): Act => ({ how, frames: full ? FULL : QUICK, full, prep: hover, act: () => pressOnce(page, c, control) });
	const at = async () => (await centre(target)) ?? { x: 0, y: 0, width: 0, height: 0 };
	const repeat: Act = { how: 'three quick presses', frames: QUICK, prep: hover, act: async () => {
		const p = await at();
		for (let i = 0; i < 3; i++) {
			await page.mouse.click(p.x, p.y);
			await sleep(60);
		}
	} };
	const midway: Act = { how: MIDWAY, frames: QUICK, prep: hover, act: async () => {
		const p = await at();
		await page.mouse.click(p.x, p.y);
		await sleep(150);
		await page.mouse.click(p.x, p.y);
	} };
	const drag = (how: string, dx: (w: number) => number, dy: number): Act => ({ how, frames: FULL, full: true, prep: hover, act: async () => {
		const p = await at();
		await page.mouse.move(p.x, p.y);
		await page.mouse.down();
		// The pointer never leaves the scope: a drag ends at its edge at the furthest.
		const box = (await bounds()) ?? { x: -Infinity, y: -Infinity, width: Infinity, height: Infinity };
		const x = Math.min(Math.max(p.x + dx(p.width), box.x + 2), box.x + box.width - 2);
		const y = Math.min(Math.max(p.y + dy, box.y + 2), box.y + box.height - 2);
		await page.mouse.move(x, y, { steps: 10 });
		await page.mouse.up();
	} });
	const hold: Act = { how: 'hold 1 s, then release', frames: HOLD, full: true, prep: hover, act: async () => {
		const p = await at();
		await page.mouse.move(p.x, p.y);
		await page.mouse.down();
		await sleep(1_000);
		await page.mouse.up();
	} };
	// A wheel the control does not take scrolls the page: that scroll is put back before the first frame, so only the control's answer is seen.
	const wheel: Act = { how: 'mouse wheel over it', frames: QUICK, prep: hover, before: true, act: async () => {
		const y = await page.evaluate(() => scrollY);
		await page.mouse.wheel(0, 240);
		await sleep(150);
		await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
	} };
	switch (control.kind) {
		case 'range':
			return [drag('drag the thumb', (w) => w * 0.3, 0), key('ArrowRight ×3', ['ArrowRight', 'ArrowRight', 'ArrowRight']), key('Home', ['Home']), key('End', ['End']), wheel];
		case 'grab':
			return [press('click', true), drag('drag', () => 90, 30), hold, wheel, ...(control.focusable ? [key('Enter', ['Enter']), key('Space', [' '])] : []), repeat];
		case 'toggle':
			return [press('click', true), key('Space', [' ']), ...(control.role === 'radio' || control.role === 'tab' ? [key('ArrowRight', ['ArrowRight'])] : []), repeat];
		case 'text':
			return [{ how: 'type "Ada 42"', frames: FULL, full: true, prep: focus, act: () => page.keyboard.type('Ada 42', { delay: 30 }) }];
		case 'select':
			return [{ how: 'choose another option', frames: FULL, full: true, prep: focus, act: async () => {
				const values = await target.evaluate((el) => [...(el as HTMLSelectElement).options].map((o) => o.value)).catch(() => [] as string[]);
				const now = await target.inputValue().catch(() => '');
				const other = values.find((v) => v !== now);
				if (other !== undefined) await target.selectOption(other);
			} }];
		case 'link':
			return control.samePage ? [press('click', true), key('Enter', ['Enter'])] : [];
		default:
			return [press('click', true), key('Enter', ['Enter']), key('Space', [' ']), repeat, midway];
	}
}

const quiet = (u: Use) => !u.by2s;

const failedUse = (how: string, error: Error): Use => ({ how, by300: false, by2s: false, picture: false, area: 0, text: { added: [], removed: [] }, tree: { added: [], removed: [] }, sounds: [], requested: [], errors: [], failed: [], note: `the use failed: ${error.message.split('\n')[0]}` });

interface Explored {
	readonly record: ScopeRecord;
	readonly touched: Map<string, Use>;
}

/** One page's share of a scope: the lead also takes the phone page, the shots at rest and the accessibility checks. */
async function exploreScope(browser: Browser, c: ScopeCtx, progress: (line: string) => void): Promise<Explored> {
	const lead = c.part.k === 0;
	const ms: Record<string, number> = {};
	let t = Date.now();
	const lap = (phase: string) => {
		ms[phase] = (ms[phase] ?? 0) + Date.now() - t;
		c.spans.push({ phase, from: t, to: Date.now() });
		t = Date.now();
	};
	const sc = { scope: c.selector, index: c.index };
	const desk = await openScopePage(browser, c.origin, c.route, DESKTOP);
	const page = desk.watched.page;
	try {
		const scope = scopeLocator(page, c);
		const scopeBounds = async () => (await scope.boundingBox({ timeout: 2_000 }).catch(() => null)) ?? undefined;
		await scope.scrollIntoViewIfNeeded({ timeout: 5_000 });
		await markHandlers(page, c.selector).catch(() => {});
		const all = await page.evaluate(findControls, { ...sc, leave: [...c.leave], mark: MARK, prefix: c.prefix });
		const share = Math.ceil(all.length / c.part.of);
		const found = all.slice(c.part.k * share, (c.part.k + 1) * share);
		lap('load');

		const rest: { -readonly [K in keyof ScopeRecord['rest']]: string } = {};
		const restShot = async (p: Page, name: 'light1280' | 'dark1280' | 'light390' | 'dark390', scheme: 'light' | 'dark') => {
			await p.emulateMedia({ colorScheme: scheme });
			await sleep(250);
			const file = `${c.prefix}rest-${name}.png`;
			c.strips.set(file, await shot(scopeLocator(p, c)));
			rest[name] = file;
		};
		if (lead) {
			await restShot(page, 'dark1280', 'dark');
			await restShot(page, 'light1280', 'light');
		}
		// What moves on its own at rest is no answer to any control.
		const a = await shot(scope);
		await sleep(400);
		const b = await shot(scope);
		await sleep(400);
		const d = await shot(scope);
		c.ambient = [...regions(a, b, []), ...regions(a, d, [])];
		const restSize = pngSize(a);
		const ambient = Math.min(1, c.ambient.reduce((s, r) => s + area(r), 0) / (restSize.width * restSize.height || 1));
		lap('rest');

		// A phone page works alongside, for the whole scope: shots at rest, then a tap on each control.
		let touchFailure: string | undefined;
		const touchWork = (async () => {
			const touched = new Map<string, Use>();
			if (!lead) return touched;
			const phone = await openScopePage(browser, c.origin, c.route, PHONE, true);
			const pp = phone.watched.page;
			try {
				const pscope = scopeLocator(pp, c);
				const touch = await pp.context().newCDPSession(pp);
				await pscope.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});
				await pp.evaluate(findControls, { ...sc, leave: [...c.leave], mark: MARK, prefix: c.prefix });
				await restShot(pp, 'dark390', 'dark');
				await restShot(pp, 'light390', 'light');
				for (const control of all) {
					if (Date.now() > c.deadline || (control.kind === 'link' && !control.samePage)) continue;
					const target = controlLocator(pp, control.id);
					const tap: Act = { how: 'tap at 390 px', frames: QUICK, act: async () => {
						const box = await target.boundingBox({ timeout: 2_000 });
						if (!box) throw new Error('not on the page at 390 px');
						// A finger rests a moment before it lifts; Playwright's tap lifts in the same instant.
						const point = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
						await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point });
						await sleep(70);
						await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
					} };
					const use = await watchUse(phone.watched, c, control, tap, `${control.id}-tap.png`).catch((error: Error) => failedUse(tap.how, error));
					touched.set(control.id, use);
					if (use.navigated || use.note) {
						if (use.note === SERVER_DOWN) await serverBack(c.origin);
						await load(pp, new URL(c.route, c.origin).href).catch(() => {});
						await pscope.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});
						await pp.evaluate(findControls, { ...sc, leave: [...c.leave], mark: MARK, prefix: c.prefix }).catch(() => {});
					}
				}
			} finally {
				await phone.context.close().catch(() => {});
			}
			return touched;
		})().catch((error: Error) => {
			touchFailure = error.message.split('\n')[0];
			return new Map<string, Use>();
		});


		const controls: ControlRecord[] = [];
		for (const control of found) {
			const uses: Use[] = [];
			const steps = plan(page, c, control, scopeBounds);
			if (!steps.length) uses.push({ how: 'not used', by300: false, by2s: false, picture: false, area: 0, text: { added: [], removed: [] }, tree: { added: [], removed: [] }, sounds: [], requested: [], errors: [], failed: [], note: `it leaves the page (${control.href})` });
			for (const [k, step] of steps.entries()) {
				if (step.how === MIDWAY && !uses[0]?.animates) continue;
				if (Date.now() > c.deadline) {
					uses.push({ how: step.how, by300: false, by2s: false, picture: false, area: 0, text: { added: [], removed: [] }, tree: { added: [], removed: [] }, sounds: [], requested: [], errors: [], failed: [], note: 'not used: the time budget ran out' });
					continue;
				}
				let use = await watchUse(desk.watched, c, control, step, `${control.id}-${k + 1}.png`).catch((error: Error) => failedUse(step.how, error));
				if (use.note === SERVER_DOWN || /ERR_CONNECTION|ERR_EMPTY_RESPONSE|context/.test(use.note ?? '')) {
					// Once the server answers again, the page is loaded afresh and the use made once more.
					await serverBack(c.origin);
					await load(page, new URL(c.route, c.origin).href).catch(() => {});
					await scope.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});
					await page.evaluate(findControls, { ...sc, leave: [...c.leave], mark: MARK, prefix: c.prefix }).catch(() => {});
					use = await watchUse(desk.watched, c, control, step, `${control.id}-${k + 1}.png`).catch((error: Error) => failedUse(step.how, error));
				}
				uses.push(use);
				if (use.navigated || use.note?.startsWith('the use failed')) {
					await load(page, new URL(c.route, c.origin).href).catch(() => {});
					await scope.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});
					await page.evaluate(findControls, { ...sc, leave: [...c.leave], mark: MARK, prefix: c.prefix }).catch(() => {});
				}
				// A first press that changed nothing is pressed once more: an answer to the second is a lost first press.
				if (k === 0 && quiet(use) && (control.kind === 'button' || control.kind === 'toggle' || control.kind === 'grab')) {
					uses.push(await watchUse(desk.watched, c, control, { how: 'click again (second press)', frames: FULL, full: true, act: () => pressOnce(page, c, control) }, `${control.id}-1b.png`).catch((error: Error) => failedUse('click again (second press)', error)));
				}
			}
			controls.push({ id: control.id, kind: control.kind, role: control.role, name: control.name, cursor: control.cursor, uses, flags: [] });
			progress(`  ${c.prefix} ${control.name || control.role}: ${uses.filter((u) => u.by2s).length}/${uses.length} uses changed something`);
		}
		lap('explore');

		const scopeFlags: Flag[] = [];
		// A scope left changed, with no control that still changes it, is stuck.
		const end = await shot(scope);
		const leftChanged = regions(a, end, c.ambient).length > 0;
		if (leftChanged && controls.length && Date.now() < c.deadline) {
			let any = false;
			for (const control of found) {
				const first = plan(page, c, control, scopeBounds)[0];
				if (!first) continue;
				const use = await watchUse(desk.watched, c, control, { ...first, frames: QUICK, full: false }, `${control.id}-leave.png`).catch((error: Error) => failedUse(first.how, error));
				if (use.by2s) {
					any = true;
					break;
				}
			}
			if (!any) scopeFlags.push({ kind: 'stuck', detail: `after the last use (${controls.at(-1)?.name}) the scope stays changed and no control changes it again` });
		}
		lap('stuck');

		// A fresh page: Tab order, traps and axe at rest, then the first use again of every control that answered nothing.
		await load(page, new URL(c.route, c.origin).href);
		await page.waitForLoadState('networkidle', { timeout: 2_000 }).catch(() => {});
		await scope.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});
		await page.evaluate(findControls, { ...sc, leave: [...c.leave], mark: MARK, prefix: c.prefix });
		const order = lead ? await page.evaluate(focusables, sc) : [];
		const tabOrder: string[] = [];
		const traps: string[] = [];
		if (order.length) {
			await page.locator(`[data-markless-migrate-record-focus="${order[0]!.id}"]`).focus().catch(() => {});
			const names = new Map(order.map((o) => [o.id, o.name]));
			let now = await page.evaluate(activeFocus);
			for (let i = 0; i < order.length + 2 && now && names.has(now); i++) {
				tabOrder.push(names.get(now)!);
				await page.keyboard.press('Tab');
				now = await page.evaluate(activeFocus);
			}
			for (const o of order) {
				for (const key of ['Tab', 'Shift+Tab']) {
					await page.locator(`[data-markless-migrate-record-focus="${o.id}"]`).focus().catch(() => {});
					const from = await page.evaluate(activeFocus);
					if (from !== o.id) continue;
					await page.keyboard.press(key);
					if ((await page.evaluate(activeFocus)) === o.id) traps.push(`${o.name} (${key})`);
				}
			}
			await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
		}
		await page.evaluate(removeEdges).catch(() => {});
		if (lead) await page.evaluate(`${axe()}\n;void 0;`);
		const violations = !lead ? { violations: [] } : (await page.evaluate(
			({ selector, index }) => (window as unknown as { axe: { run: (ctx: Element, opts: object) => Promise<unknown> } }).axe.run(document.querySelectorAll(selector)[index]!, { resultTypes: ['violations'] }),
			{ selector: c.selector, index: c.index },
		)) as { violations: { id: string; impact: string | null; help: string; nodes: { target: unknown[] }[] }[] };
		const axeFound = violations.violations.map((v) => ({ id: v.id, impact: v.impact ?? 'unknown', help: v.help, count: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.map(String).join(' ')) }));
		lap('a11y');

		for (const control of controls) {
			if (control.uses.some((u) => u.by2s) || !control.uses.length || Date.now() > c.deadline) continue;
			const first = plan(page, c, found.find((f) => f.id === control.id)!, scopeBounds)[0];
			if (!first) continue;
			(control as { fresh?: Use }).fresh = await watchUse(desk.watched, c, control, first, `${control.id}-fresh.png`).catch((error: Error) => failedUse(first.how, error));
		}
		lap('recheck');

		const touched = await touchWork;
		lap('touch');
		if (touchFailure) scopeFlags.push({ kind: 'not-recorded', detail: `the 390 px page failed: ${touchFailure}` });
		for (const trap of traps) scopeFlags.push({ kind: 'tab-trap', detail: `Tab cannot leave ${trap}` });
		return { record: { selector: c.selector, index: c.index, label: all.map((f) => f.name).filter(Boolean).slice(0, 4).join(', '), controls, rest, ambient: Math.round(ambient * 1000) / 1000, ambientBoxes: c.ambient, axe: axeFound, tabOrder, traps, flags: scopeFlags, ms }, touched };
	} finally {
		await desk.context.close().catch(() => {});
	}
}

const digitless = (lines: readonly string[]) => lines.map((l) => l.replace(/[-+]?\d[\d.,:%]*/g, '#')).sort();

/** The flags a control's uses add up to. */
export function flagControls(controls: ControlRecord[]): void {
	const sounded = controls.filter((c) => c.uses.some((u) => u.sounds.length));
	for (const c of controls) {
		const used = c.uses.filter((u) => !u.note?.startsWith('not used') && u.how !== 'not used' && u.note !== SERVER_DOWN);
		const flags: Flag[] = [];
		if (!used.length) {
			flags.push({ kind: 'not-used', detail: c.uses[0]?.note ?? 'nothing to do with it' });
			c.flags = flags;
			continue;
		}
		const alive = used.filter((u) => u.by2s);
		const sounds = [...new Set(used.flatMap((u) => u.sounds))];
		if (!alive.length) {
			if (c.fresh?.by2s) flags.push({ kind: 'stuck', detail: `it changed nothing after the other controls were used, but does on a fresh page (${c.fresh.how})` });
			else flags.push({ kind: 'dead', detail: `${used.length} uses (${used.map((u) => u.how).join(', ')}) changed nothing in 2 s${c.fresh ? ', nor on a fresh page' : ''}${sounds.length ? `; it only plays ${sounds.join(', ')}` : ''}` });
		}
		const pictured = used.some((u) => u.picture);
		const textual = used.filter((u) => u.text.added.length + u.text.removed.length + u.tree.added.length + u.tree.removed.length > 0);
		if (alive.length && !pictured && textual.length) {
			const numbers = textual.every((u) => JSON.stringify(digitless(u.text.added)) === JSON.stringify(digitless(u.text.removed)) && JSON.stringify(digitless(u.tree.added)) === JSON.stringify(digitless(u.tree.removed)));
			const sample = textual[0]!;
			const said = sample.text.removed.length || sample.text.added.length ? `"${sample.text.removed.join(' | ')}" to "${sample.text.added.join(' | ')}"` : `${sample.tree.removed.join(' | ')} to ${sample.tree.added.join(' | ')}`;
			if (numbers) flags.push({ kind: 'number-only', detail: `only a number changes (${said}); the picture stays the same` });
		}
		const verb = c.name.match(MOTION_VERB)?.[0];
		if (verb && !pictured) flags.push({ kind: 'label-mismatch', detail: `the label says "${c.name}", but nothing in the picture moved${alive.length ? ' (only text changed)' : ''}` });
		const first = used[0]!;
		const second = used.find((u) => u.how === 'click again (second press)');
		if (!first.by2s && second?.by2s) flags.push({ kind: 'first-press-lost', detail: `the first ${first.how} changed nothing; the second did (first change at ${second.firstMs ?? '?'} ms)` });
		if (!sounds.length && sounded.length && sounded.length < controls.length && c.kind !== 'text') flags.push({ kind: 'silent', detail: `no sound, while ${sounded.map((s) => `"${s.name}"`).slice(0, 3).join(', ')} play one` });
		const unreachable = used.filter((u) => u.note?.startsWith('the input failed'));
		if (unreachable.length) flags.push({ kind: 'unreachable', detail: `${unreachable.map((u) => u.how).join(', ')}: ${unreachable[0]!.note!.replace('the input failed: ', '')}` });
		const errors = [...new Set([...used, ...(c.touch ? [c.touch] : [])].flatMap((u) => u.errors.map((e) => `${u.how}: ${e}`)))];
		if (errors.length) flags.push({ kind: 'console-error', detail: errors.slice(0, 3).join('; ') });
		const failed = [...new Set(used.flatMap((u) => u.failed))];
		if (failed.length) flags.push({ kind: 'failed-request', detail: failed.slice(0, 3).join('; ') });
		if (c.touch && !c.touch.by2s && !c.touch.note && alive.length) flags.push({ kind: 'touch-dead', detail: 'a tap at 390 px changed nothing, while a mouse use did' });
		c.flags = flags;
	}
}

async function readKept(against: string, route: string): Promise<{ record: RouteRecord; dir: string } | undefined> {
	for (const dir of [against, join(against, routeFolder(route))]) {
		const text = await readFile(join(dir, 'record.json'), 'utf8').catch(() => undefined);
		if (!text) continue;
		const record = JSON.parse(text) as RouteRecord;
		if (record.route === route) return { record, dir };
	}
	return undefined;
}

export async function recordRoute(browser: Browser, options: RecordOptions, route: string): Promise<{ record: RouteRecord; dir: string }> {
	const progress = options.progress ?? (() => {});
	const started = Date.now();
	const deadline = started + (options.budgetSeconds ?? 120) * 1000;
	const probe = await browser.newContext({ viewport: DESKTOP });
	const scopes = options.scopes;
	const matches: { selector: string; index: number; controls: number }[] = [];
	const loadErrors: string[] = [];
	try {
		const page = await probe.newPage();
		page.on('pageerror', (e) => loadErrors.push(consoleErrorText(`${e.name}: ${e.message}`, [options.origin])));
		await load(page, new URL(route, options.origin).href);
		// A match holding another (a figure wrapping a playground, editor and all, around its result) gives way to the inner one, so the run stays inside the demo.
		const found = await page.evaluate((selectors) => {
			const all = selectors.flatMap((selector) => [...document.querySelectorAll(selector)].map((el, index) => ({ el, selector, index })));
			const kept = all.filter((m) => !all.some((o) => o.el !== m.el && m.el.contains(o.el)));
			return kept.filter((m, k) => kept.findIndex((o) => o.el === m.el) === k).map(({ selector, index }) => ({ selector, index }));
		}, [...scopes]);
		await markHandlers(page, scopes.join(', ')).catch(() => {});
		for (const m of found) matches.push({ ...m, controls: (await page.evaluate(findControls, { scope: m.selector, index: m.index, leave: [...options.leave], mark: `${MARK}-count`, prefix: 'n' })).length });
	} finally {
		await probe.close();
	}
	progress(`${route}: ${matches.length} scope${matches.length === 1 ? '' : 's'} (${scopes.join(', ')})`);
	const scanned = Date.now();
	const spans: ScopeCtx['spans'] = [];
	const strips = new Map<string, Buffer>();
	const outDir = join(options.dir, routeFolder(route));
	const kept = options.against ? await readKept(options.against, route) : undefined;
	const keptImages = new Map<string, Buffer>();
	if (kept)
		for (const s of kept.record.scopes)
			for (const file of Object.values(s.rest)) {
				const data = file ? await readFile(join(kept.dir, file)).catch(() => undefined) : undefined;
				if (file && data) keptImages.set(file, data);
			}
	const parts = matches.flatMap((m, k) => {
		const of = Math.max(1, Math.ceil(m.controls / CONTROLS_PER_PAGE));
		return Array.from({ length: of }, (_, j) => ({ ...m, scope: k, part: { k: j, of } }));
	});
	const explored = await pool<(typeof parts)[number], Explored>(parts, options.parallel ?? 10, async (p) => {
		const ctx = (): ScopeCtx => ({ selector: p.selector, index: p.index, part: p.part, prefix: `s${p.scope + 1}`, leave: options.leave, origin: options.origin, route, out: outDir, deadline, ambient: [], spans, strips });
		const failed = (error: Error, notes: string[]): Explored => ({ record: { selector: p.selector, index: p.index, label: '', controls: [], rest: {}, ambient: 0, ambientBoxes: [], axe: [], tabOrder: [], traps: [], flags: [{ kind: 'not-recorded', detail: error.message.split('\n')[0] ?? 'failed' }], notes, ms: {} }, touched: new Map() });
		try {
			return await exploreScope(browser, ctx(), progress);
		} catch (error) {
			// The dev server, not the page: it dropped a connection while rebuilding for someone else.
			if (!/ERR_EMPTY_RESPONSE|ERR_CONNECTION/.test((error as Error).message)) return failed(error as Error, []);
			const note = `the dev server dropped a connection (${(error as Error).message.split('\n')[0]}); this part was recorded again from the start`;
			const again = await exploreScope(browser, ctx(), progress).catch((e: Error) => failed(e, [note]));
			return { ...again, record: { ...again.record, notes: [...(again.record.notes ?? []), note] } };
		}
	});
	const records: ScopeRecord[] = matches.map((m, k) => {
		const mine = explored.filter((_, i) => parts[i]!.scope === k);
		const lead = mine[0]!.record;
		const controls = mine.flatMap((e) => e.record.controls).sort((a, b) => Number(a.id.split('c').at(-1)) - Number(b.id.split('c').at(-1)));
		const touched = new Map(mine.flatMap((e) => [...e.touched]));
		for (const control of controls) {
			const touch = touched.get(control.id);
			if (touch) (control as { touch?: Use }).touch = touch;
		}
		flagControls(controls);
		const ms: Record<string, number> = {};
		for (const e of mine) for (const [phase, t] of Object.entries(e.record.ms)) ms[phase] = Math.max(ms[phase] ?? 0, t);
		return { ...lead, controls, flags: mine.flatMap((e) => e.record.flags), notes: [...new Set(mine.flatMap((e) => e.record.notes ?? []))], ms, ...(mine.length > 1 ? { pages: mine.length } : {}) };
	});
	const profile: Record<string, number> = { scan: scanned - started, ...wallTimes(spans) };
	const writeStart = Date.now();
	await rm(outDir, { recursive: true, force: true });
	await mkdir(outDir, { recursive: true });
	await Promise.all([...strips].map(([file, data]) => writeFile(join(outDir, file), data)));
	const base: RouteRecord = { route, origin: options.origin, at: new Date().toISOString(), scopes: records, loadErrors: [...new Set(loadErrors)], profile, totalMs: 0 };
	const against = kept ? { dir: kept.dir, differences: compareRecords(kept.record, base, (file) => keptImages.get(file), (file) => strips.get(file)) } : options.against ? { dir: options.against, differences: [`no kept record of ${route} in ${options.against}`] } : undefined;
	profile.write = Date.now() - writeStart;
	const record: RouteRecord = { ...base, ...(against ? { against } : {}), totalMs: Date.now() - started };
	await writeFile(join(outDir, 'record.json'), `${JSON.stringify(record, null, '\t')}\n`);
	await writeFile(join(outDir, 'record.md'), recordMarkdown(record));
	return { record, dir: outDir };
}

export async function record(options: RecordOptions): Promise<{ record: RouteRecord; dir: string }[]> {
	const browser = await chromium.launch({ ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs], args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
	try {
		const out: { record: RouteRecord; dir: string }[] = [];
		for (const route of options.routes) out.push(await recordRoute(browser, options, route));
		return out;
	} finally {
		await browser.close().catch(() => {});
	}
}

/** Wall time of each phase: how long at least one scope was in it, as scopes run side by side. */
export function wallTimes(spans: readonly { phase: string; from: number; to: number }[]): Record<string, number> {
	const out: Record<string, number> = {};
	for (const phase of [...new Set(spans.map((s) => s.phase))]) {
		const sorted = spans.filter((s) => s.phase === phase).sort((a, b) => a.from - b.from);
		let total = 0;
		let end = -Infinity;
		for (const s of sorted) {
			total += Math.max(0, s.to - Math.max(s.from, end));
			end = Math.max(end, s.to);
		}
		out[phase] = total;
	}
	return out;
}

export function profileLine(r: RouteRecord): string {
	const parts = Object.entries(r.profile)
		.filter(([, ms]) => ms > 0)
		.map(([phase, ms]) => `${phase} ${(ms / 1000).toFixed(1)} s`);
	return `${r.route}: ${(r.totalMs / 1000).toFixed(1)} s (${parts.join(', ')})`;
}
