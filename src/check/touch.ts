// A finger's tap on a phone: every control the journeys clicked on the desktop is tapped at phone width with touch input, old and new, in WebKit as an iPhone and in Chromium as an Android phone.
import { requestsInFlight } from './requests-in-flight.ts';
import { devices, type Browser } from 'playwright';
import { openPage, type SideEnv } from './browser.ts';
import { withDrawnSeed } from './freeze.ts';
import { routePath } from './hash-routes.ts';
import { loadPage } from './infrastructure.ts';
import { domQuiet, localUrl, locate, pool, quiet, snapshot, stepDiff, type Target } from './journeys.ts';
import { alike, TOUCH_PROFILES, type Tap, type TouchOptions, type TouchProfileName, type TouchRow } from './touch-compare.ts';
import { armTap, readTap, watchTaps, type TapEvidence } from './touch-evidence-page.ts';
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
	const pending = requestsInFlight(page);
	const inflight = () => pending.size;
	// Read as a journey's step is: no request in flight and no timer or animation of up to a second still due (quiet), then
	// the DOM still. Network idle and a still DOM alone let a tap be read before an answer the page set on a timer: the
	// shadcn inline-citation port shows its card a few hundred ms after the tap, read as no answer in 4 of 5 taps on one runner
	// (read 101 to 443 ms after the tap) and answered on the others (read 321 to 1,727 ms after).
	const settled = async () => {
		await page.waitForLoadState('networkidle', { timeout: SETTLE_MS }).catch(() => {});
		await quiet(page, inflight);
		await domQuiet(page);
	};
	const taps: Tap[] = [];
	try {
		await page.addInitScript(watchTaps);
		await loadPage(page, new URL(route, env.origin).href);
		await settled();
		// The route the page is at, as the journeys read it: a hash-routed page keeps it after the `#`.
		const here = () => routePath(page.url(), env.routing);
		const start = new URL(here()).pathname;
		for (const target of targets) {
			const before = await snapshot(page, origins);
			let armed: ReturnType<typeof armTap> | undefined;
			const evidence = async (): Promise<{ evidence?: TapEvidence }> => {
				if (!armed) return {};
				const read = await page.evaluate(readTap).catch(() => undefined);
				const { at, ...facts } = armed;
				return { evidence: { ...facts, events: read?.events ?? [], ran: read?.ran ?? [], timing: { at, read: read?.read ?? -1, events: read?.eventMs ?? [] } } };
			};
			try {
				const control = locate(page, target);
				// The page is settled: one wait says that it does not show this control at a phone's width.
				await control.waitFor({ state: 'attached', timeout: TAP_MS }).catch(() => {
					throw new Error('the control is not on the page');
				});
				await control.scrollIntoViewIfNeeded({ timeout: TAP_MS }).catch(() => {});
				// The point Playwright's tap lands on: the middle of the control's box.
				const box = await control.boundingBox({ timeout: TAP_MS }).catch(() => null);
				if (box) armed = await control.evaluate(armTap, [box.x + box.width / 2, box.y + box.height / 2] as const, { timeout: TAP_MS }).catch(() => undefined);
				await control.tap({ timeout: TAP_MS });
			} catch (error) {
				taps.push({ url: localUrl(here(), env.origin), navigated: false, added: [], removed: [], failed: (error as Error).message.split('\n')[0]!, ...(await evidence()) });
				break;
			}
			await settled();
			const { added, removed } = stepDiff(before, await snapshot(page, origins));
			taps.push({ url: localUrl(here(), env.origin), navigated: new URL(here()).pathname !== start, added: added.sort(), removed: removed.sort(), ...(await evidence()) });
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

/** One phone's taps: its browser, viewport and user agent; `all` runs each control's journey with up to four pages at once. */
function phone(browsers: Browsers, profile: (typeof TOUCH_PROFILES)[number], route: string) {
	const browser = profile.engine === 'webkit' ? browsers.webkit : browsers.chromium;
	if (!browser) throw new Error(`taps on ${profile.label} need WebKit, which this check did not start`);
	const userAgent = devices[profile.device]!.userAgent;
	const viewport = touchViewport(profile.name);
	const env = (side: SideEnv): SideEnv => (side.userAgent ? side : { ...side, userAgent });
	const one = async (side: SideEnv, targets: readonly Target[]): Promise<Tap[]> => tapsOf(await tapJourney(browser, env(side), route, viewport, targets), targets.length);
	return { one, all: (side: SideEnv, list: readonly (readonly Target[])[]) => pool(list, CONCURRENCY, (targets) => one(side, targets)) };
}

const wantedProfiles = (options: TouchOptions) => TOUCH_PROFILES.filter((p) => (options.profiles ?? TOUCH_PROFILES.map((x) => x.name)).includes(p.name));

// Rounds of OLD then NEW taken in turn where the first taps differ: five runs a side let a one-sided exact test reach 0.05.
const ROUNDS = 4;

/** OLD's first taps of one control on one phone: what a check's first pass takes on OLD, and what decides whether rounds are needed. */
export interface OldTaps {
	readonly targets: readonly Target[];
	readonly first: readonly Tap[];
}

/** OLD's first taps of a control a phone tapped, stored; undefined where none are, and OLD's first pass is tapped live. */
export type StoredTaps = (profile: TouchProfileName, targets: readonly Target[]) => Pick<OldTaps, 'first'> | undefined;

/** Takes one unit of a stage's work back from an earlier part of a check, or does it and keeps it (continuation.ts). */
export type KeepUnit = <T>(name: string, inputs: unknown, work: () => Promise<T>) => Promise<T>;

/** OLD's first pass alone: each control tapped on a freshly loaded page per phone, as a check's first pass taps OLD. */
export async function observeOldTouch(browsers: Browsers, old: SideEnv, route: string, controls: readonly (readonly Target[])[], options: TouchOptions = {}): Promise<{ readonly profile: TouchProfileName; readonly controls: readonly OldTaps[] }[]> {
	return Promise.all(wantedProfiles(options).map(async (profile) => {
		const first = await phone(browsers, profile, route).all(old, controls);
		return { profile: profile.name, controls: controls.map((targets, i) => ({ targets, first: first[i]! })) };
	}));
}

/**
 * Each control tapped once on a freshly loaded page per side and phone; where OLD and NEW differ, rounds of both in turn.
 * OLD's first pass comes from `stored` where it holds it; the rounds are always taken live on both sides, since they compare
 * OLD and NEW under the same load, which a stored run was not taken under.
 */
export async function observeTouch(browsers: Browsers, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, controls: readonly (readonly Target[])[], options: TouchOptions = {}, stored?: StoredTaps, keep?: KeepUnit): Promise<TouchRow> {
	// The two phones are different browsers: each taps on its own, at the same time.
	const profiles = await Promise.all(wantedProfiles(options).map(async (profile): Promise<TouchRow['profiles'][number]> => {
		const tap = phone(browsers, profile, route);
		const kept = controls.map((targets) => stored?.(profile.name, targets));
		const live = controls.flatMap((_, i) => (kept[i] ? [] : [i]));
		// With `keep` (a route that continues across parts), each control's taps are kept as they finish, inside the same pool.
		const unit = <T>(name: string, targets: readonly Target[], work: () => Promise<T>) => (keep ? keep(`${profile.name}: ${name}`, targets, work) : work());
		const tapAll = (side: SideEnv, name: string, list: readonly (readonly Target[])[]) => pool(list, CONCURRENCY, (targets) => unit(name, targets, () => tap.one(side, targets)));
		const [observed, news] = await Promise.all([tapAll(sides.old, 'old taps', live.map((i) => controls[i]!)), tapAll(sides.new, 'new taps', controls)]);
		const olds = controls.map((_, i) => kept[i]?.first ?? observed[live.indexOf(i)]!);
		const differing = controls.flatMap((_, i) => (olds[i]!.every((t, k) => alike(t, news[i]![k]!)) ? [] : [i]));
		// Each round taps OLD then NEW straight after it, so both sides meet the same load.
		const rounds = await pool(differing, CONCURRENCY, (i) => unit('rounds', controls[i]!, async () => {
			const out: { old: Tap[]; new: Tap[] }[] = [];
			for (let r = 0; r < ROUNDS; r++) {
				// The first round with the drawn seed on both sides, so a value the page draws at random is told from one it keeps.
				const seeded = (side: SideEnv) => (r === 0 ? { ...side, freeze: withDrawnSeed(side.freeze) } : side);
				const old = await tap.one(seeded(sides.old), controls[i]!);
				out.push({ old, new: await tap.one(seeded(sides.new), controls[i]!) });
			}
			return out;
		}));
		return {
			profile: profile.name,
			controls: controls.map((targets, i) => {
				const at = differing.indexOf(i);
				return at < 0 ? { targets, old: [olds[i]!], new: news[i]! } : { targets, old: [olds[i]!, ...rounds[at]!.map((r) => r.old)], new: news[i]!, news: rounds[at]!.map((r) => r.new), ...(sides.old.freeze && sides.new.freeze ? { drawn: true as const } : {}) };
			}),
		};
	}));
	return { profiles };
}
