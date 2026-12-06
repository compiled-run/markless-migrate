// A finger's tap on a phone: every control the journeys clicked on the desktop is tapped at phone width with touch input, old and new, in WebKit as an iPhone and in Chromium as an Android phone.
import { devices, type Browser } from 'playwright';
import { openPage, type SideEnv } from './browser.ts';
import { loadPage } from './infrastructure.ts';
import { domQuiet, localUrl, locate, pool, snapshot, stepDiff, type Target } from './journeys.ts';
import { alike, TOUCH_PROFILES, type Tap, type TouchOptions, type TouchProfileName, type TouchRow } from './touch-compare.ts';
import type { Viewport } from './types.ts';

const TAP_MS = 3_000;
const SETTLE_MS = 3_000;
const CONCURRENCY = 4;

/** Each phone's viewport and user agent, from Playwright's device list. */
export const touchViewport = (name: string): Viewport => {
	const p = TOUCH_PROFILES.find((x) => x.name === name)!;
	return { name: p.name, ...devices[p.device]!.viewport, isMobile: true };
};

/** One journey of taps on a freshly loaded page: each tap's target found as the journeys find it, tapped, and what the page then shows read. */
async function tapJourney(browser: Browser, env: SideEnv, route: string, viewport: Viewport, targets: readonly Target[]): Promise<Tap[]> {
	const { context, page } = await openPage(browser, env, viewport, { sameOriginOnly: true });
	const origins = [new URL(env.origin).origin];
	const settled = async () => {
		await page.waitForLoadState('networkidle', { timeout: SETTLE_MS }).catch(() => {});
		await domQuiet(page);
	};
	const taps: Tap[] = [];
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
		}
		return taps;
	} catch (error) {
		return [...taps, { url: '', navigated: false, added: [], removed: [], failed: (error as Error).message.split('\n')[0]! }];
	} finally {
		await context.close().catch(() => {});
	}
}

const tapsOf = (run: readonly Tap[] | undefined, n: number): Tap[] => Array.from({ length: n }, (_, k) => run?.[k] ?? { url: '', navigated: false, added: [], removed: [], failed: k > 0 && run?.[k - 1]?.failed ? 'an earlier tap could not be made' : 'the page did not open' });

type Browsers = { readonly chromium: Browser; readonly webkit?: Browser };
type Taps = (side: SideEnv, list: readonly (readonly Target[])[]) => Promise<Tap[][]>;

/** One phone's taps: its browser, viewport and user agent, each control's journey run with up to four pages at once. */
function phone(browsers: Browsers, profile: (typeof TOUCH_PROFILES)[number], route: string): Taps {
	const browser = profile.engine === 'webkit' ? browsers.webkit : browsers.chromium;
	if (!browser) throw new Error(`taps on ${profile.label} need WebKit, which this check did not start`);
	const userAgent = devices[profile.device]!.userAgent;
	const viewport = touchViewport(profile.name);
	const env = (side: SideEnv): SideEnv => (side.userAgent ? side : { ...side, userAgent });
	return async (side, list) => (await pool(list, CONCURRENCY, (targets) => tapJourney(browser, env(side), route, viewport, targets))).map((run, i) => tapsOf(run, list[i]!.length));
}

const wantedProfiles = (options: TouchOptions) => TOUCH_PROFILES.filter((p) => (options.profiles ?? TOUCH_PROFILES.map((x) => x.name)).includes(p.name));

/** OLD's two runs of one control's taps on one phone: the second is the run a check takes again where OLD's first and NEW's differ. */
export interface OldTaps {
	readonly targets: readonly Target[];
	readonly first: readonly Tap[];
	readonly again: readonly Tap[];
}

/** OLD's runs of a control a phone tapped, stored; undefined where none are, and OLD is tapped live. */
export type StoredTaps = (profile: TouchProfileName, targets: readonly Target[]) => Pick<OldTaps, 'first' | 'again'> | undefined;

/** OLD's half alone: each control tapped on a freshly loaded page per phone, every control, then every control again, as a check taps OLD again. */
export async function observeOldTouch(browsers: Browsers, old: SideEnv, route: string, controls: readonly (readonly Target[])[], options: TouchOptions = {}): Promise<{ readonly profile: TouchProfileName; readonly controls: readonly OldTaps[] }[]> {
	return Promise.all(wantedProfiles(options).map(async (profile) => {
		const tapAll = phone(browsers, profile, route);
		const first = await tapAll(old, controls);
		const again = await tapAll(old, controls);
		return { profile: profile.name, controls: controls.map((targets, i) => ({ targets, first: first[i]!, again: again[i]! })) };
	}));
}

/** Each control tapped once on a freshly loaded page per side and phone; OLD again where it and NEW differ. OLD's runs come from `stored` where it holds them. */
export async function observeTouch(browsers: Browsers, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, controls: readonly (readonly Target[])[], options: TouchOptions = {}, stored?: StoredTaps): Promise<TouchRow> {
	// The two phones are different browsers: each taps on its own, at the same time.
	const profiles = await Promise.all(wantedProfiles(options).map(async (profile): Promise<TouchRow['profiles'][number]> => {
		const tapAll = phone(browsers, profile, route);
		const kept = controls.map((targets) => stored?.(profile.name, targets));
		const live = controls.flatMap((_, i) => (kept[i] ? [] : [i]));
		const [observed, news] = await Promise.all([tapAll(sides.old, live.map((i) => controls[i]!)), tapAll(sides.new, controls)]);
		const olds = controls.map((_, i) => kept[i]?.first ?? observed[live.indexOf(i)]!);
		const differing = controls.flatMap((_, i) => (olds[i]!.every((t, k) => alike(t, news[i]![k]!)) ? [] : [i]));
		const againLive = differing.filter((i) => !kept[i]);
		const tapped = await tapAll(sides.old, againLive.map((i) => controls[i]!));
		return {
			profile: profile.name,
			controls: controls.map((targets, i) => ({ targets, old: differing.includes(i) ? [olds[i]!, kept[i]?.again ?? tapped[againLive.indexOf(i)]!] : [olds[i]!], new: news[i]! })),
		};
	}));
	return { profiles };
}
