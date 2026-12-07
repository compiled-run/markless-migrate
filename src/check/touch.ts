// A finger's tap on a phone: every control the journeys clicked on the desktop is tapped at phone width with touch input, old and new, in WebKit as an iPhone and in Chromium as an Android phone.
import { devices, type Browser } from 'playwright';
import { openPage, type SideEnv } from './browser.ts';
import { loadPage, sleep } from './infrastructure.ts';
import { domQuiet, localUrl, locate, pool, snapshot, stepDiff, type Target } from './journeys.ts';
import { alike, TOUCH_PROFILES, type OwnChanges, type Tap, type TouchOptions, type TouchRow } from './touch-compare.ts';
import type { Viewport } from './types.ts';

const TAP_MS = 3_000;
const SETTLE_MS = 3_000;
const CONCURRENCY = 4;

/** Each phone's viewport and user agent, from Playwright's device list. */
export const touchViewport = (name: string): Viewport => {
	const p = TOUCH_PROFILES.find((x) => x.name === name)!;
	return { name: p.name, ...devices[p.device]!.viewport, isMobile: true };
};

/** One journey of taps on a freshly loaded page: each tap's target found as the journeys find it, tapped, and what the page then shows read. `span` hears how long after the load started the last read came. */
async function tapJourney(browser: Browser, env: SideEnv, route: string, viewport: Viewport, targets: readonly Target[], span: (ms: number) => void = () => {}): Promise<Tap[]> {
	const { context, page } = await openPage(browser, env, viewport, { sameOriginOnly: true });
	const origins = [new URL(env.origin).origin];
	const settled = async () => {
		await page.waitForLoadState('networkidle', { timeout: SETTLE_MS }).catch(() => {});
		await domQuiet(page);
	};
	const taps: Tap[] = [];
	const started = Date.now();
	try {
		await loadPage(page, new URL(route, env.origin).href);
		await settled();
		const start = new URL(page.url()).pathname;
		for (const target of targets) {
			const before = await snapshot(page, origins);
			try {
				const control = locate(page, target);
				await control.scrollIntoViewIfNeeded({ timeout: TAP_MS }).catch(() => {});
				await control.tap({ timeout: TAP_MS });
			} catch (error) {
				taps.push({ url: localUrl(page.url(), env.origin), navigated: false, added: [], removed: [], failed: (error as Error).message.split('\n')[0]! });
				break;
			}
			await settled();
			const { added, removed } = stepDiff(before, await snapshot(page, origins));
			taps.push({ url: localUrl(page.url(), env.origin), navigated: new URL(page.url()).pathname !== start, added: added.sort(), removed: removed.sort() });
			span(Date.now() - started);
		}
		return taps;
	} catch (error) {
		return [...taps, { url: '', navigated: false, added: [], removed: [], failed: (error as Error).message.split('\n')[0]! }];
	} finally {
		await context.close().catch(() => {});
	}
}

const WATCH_EVERY_MS = 250;

/**
 * A freshly loaded page left untouched, settled as a tap journey settles it, then read every quarter second until as long
 * after the load started as the side's longest tap journey read its last answer: the lines it added or removed on its own.
 */
async function untouched(browser: Browser, env: SideEnv, route: string, viewport: Viewport, spanMs: number): Promise<OwnChanges> {
	const { context, page } = await openPage(browser, env, viewport, { sameOriginOnly: true });
	const origins = [new URL(env.origin).origin];
	const added = new Set<string>();
	const removed = new Set<string>();
	const started = Date.now();
	try {
		await loadPage(page, new URL(route, env.origin).href);
		await page.waitForLoadState('networkidle', { timeout: SETTLE_MS }).catch(() => {});
		await domQuiet(page);
		let last = await snapshot(page, origins);
		for (let more = true; more; ) {
			more = Date.now() - started < spanMs;
			if (more) await sleep(WATCH_EVERY_MS);
			else await domQuiet(page);
			const now = await snapshot(page, origins);
			const d = stepDiff(last, now);
			for (const l of d.added) added.add(l);
			for (const l of d.removed) removed.add(l);
			last = now;
		}
	} catch {
		// A page that could not be watched shows no change of its own; its taps are judged as they came.
	} finally {
		await context.close().catch(() => {});
	}
	return { added: [...added].sort(), removed: [...removed].sort() };
}

const union = (all: readonly OwnChanges[]): OwnChanges => ({ added: [...new Set(all.flatMap((o) => o.added))].sort(), removed: [...new Set(all.flatMap((o) => o.removed))].sort() });

const tapsOf = (run: readonly Tap[] | undefined, n: number): Tap[] => Array.from({ length: n }, (_, k) => run?.[k] ?? { url: '', navigated: false, added: [], removed: [], failed: k > 0 && run?.[k - 1]?.failed ? 'an earlier tap could not be made' : 'the page did not open' });

// Rounds of OLD then NEW taken in turn where the first taps differ: five runs a side let a one-sided exact test reach 0.05.
const ROUNDS = 4;

/** Each control tapped once on a freshly loaded page per side and phone; where OLD and NEW differ, rounds of both in turn. */
export async function observeTouch(browsers: { readonly chromium: Browser; readonly webkit?: Browser }, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, controls: readonly (readonly Target[])[], options: TouchOptions = {}): Promise<TouchRow> {
	const wanted = TOUCH_PROFILES.filter((p) => (options.profiles ?? TOUCH_PROFILES.map((x) => x.name)).includes(p.name));
	// The two phones are different browsers: each taps on its own, at the same time.
	const profiles = await Promise.all(wanted.map(async (profile): Promise<TouchRow['profiles'][number]> => {
		const browser = profile.engine === 'webkit' ? browsers.webkit : browsers.chromium;
		if (!browser) throw new Error(`taps on ${profile.label} need WebKit, which this check did not start`);
		const userAgent = devices[profile.device]!.userAgent;
		const viewport = touchViewport(profile.name);
		const env = (side: SideEnv): SideEnv => (side.userAgent ? side : { ...side, userAgent });
		const spans = { old: 0, new: 0 };
		const tap = (side: 'old' | 'new', targets: readonly Target[]) => tapJourney(browser, env(sides[side]), route, viewport, targets, (ms) => (spans[side] = Math.max(spans[side], ms)));
		const tapAll = (side: 'old' | 'new', list: readonly (readonly Target[])[]) => pool(list, CONCURRENCY, (targets) => tap(side, targets));
		const [olds, news] = await Promise.all([tapAll('old', controls), tapAll('new', controls)]);
		const differing = controls.filter((targets, i) => !tapsOf(olds[i], targets.length).every((t, k) => alike(t, tapsOf(news[i], targets.length)[k]!)));
		// Each round taps OLD then NEW straight after it, so both sides meet the same load.
		const rounds = await pool(differing, CONCURRENCY, async (targets) => {
			const out: { old: Tap[]; new: Tap[] }[] = [];
			for (let r = 0; r < ROUNDS; r++) {
				const old = tapsOf(await tap('old', targets), targets.length);
				out.push({ old, new: tapsOf(await tap('new', targets), targets.length) });
			}
			return out;
		});
		// What each page changes on its own while a tap's answer is read (a toaster's empty region mounted when a slow load
		// ends) is read on untouched pages, as many as a differing control's runs, each OLD then NEW in turn under the same load.
		const own = differing.length
			? await pool(Array.from({ length: ROUNDS + 1 }, (_, r) => r), CONCURRENCY, async () => ({ old: await untouched(browser, env(sides.old), route, viewport, spans.old), new: await untouched(browser, env(sides.new), route, viewport, spans.new) }))
			: [];
		return {
			profile: profile.name,
			...(own.length ? { own: { old: union(own.map((o) => o.old)), new: union(own.map((o) => o.new)) } } : {}),
			controls: controls.map((targets, i) => {
				const old = tapsOf(olds[i], targets.length);
				const first = tapsOf(news[i], targets.length);
				const at = differing.indexOf(targets);
				return at < 0 ? { targets, old: [old], new: first } : { targets, old: [old, ...rounds[at]!.map((r) => r.old)], new: first, news: rounds[at]!.map((r) => r.new) };
			}),
		};
	}));
	return { profiles };
}
