// A finger's tap on a phone: every control the journeys clicked on the desktop is tapped at phone width with touch input, old and new, in WebKit as an iPhone and in Chromium as an Android phone.
import { devices, type Browser } from 'playwright';
import { openPage, type SideEnv } from './browser.ts';
import { loadPage } from './infrastructure.ts';
import { domQuiet, localUrl, locate, pool, quiet, snapshot, stepDiff, type Target } from './journeys.ts';
import { alike, TOUCH_PROFILES, type Tap, type TouchOptions, type TouchRow } from './touch-compare.ts';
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
	const pending = new Set<unknown>();
	page.on('request', (r) => pending.add(r));
	page.on('requestfinished', (r) => pending.delete(r));
	page.on('requestfailed', (r) => pending.delete(r));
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
		const start = new URL(page.url()).pathname;
		for (const target of targets) {
			const before = await snapshot(page, origins);
			let armed: Omit<TapEvidence, 'read' | 'events' | 'ran'> | undefined;
			const evidence = async (): Promise<{ evidence?: TapEvidence }> => {
				if (!armed) return {};
				const read = await page.evaluate(readTap).catch(() => undefined);
				return { evidence: { ...armed, read: read?.read ?? -1, events: read?.events ?? [], ran: read?.ran ?? [] } };
			};
			try {
				const control = locate(page, target);
				await control.scrollIntoViewIfNeeded({ timeout: TAP_MS }).catch(() => {});
				// The point Playwright's tap lands on: the middle of the control's box.
				const box = await control.boundingBox({ timeout: TAP_MS }).catch(() => null);
				if (box) armed = await control.evaluate(armTap, [box.x + box.width / 2, box.y + box.height / 2] as const, { timeout: TAP_MS }).catch(() => undefined);
				await control.tap({ timeout: TAP_MS });
			} catch (error) {
				taps.push({ url: localUrl(page.url(), env.origin), navigated: false, added: [], removed: [], failed: (error as Error).message.split('\n')[0]!, ...(await evidence()) });
				break;
			}
			await settled();
			const { added, removed } = stepDiff(before, await snapshot(page, origins));
			taps.push({ url: localUrl(page.url(), env.origin), navigated: new URL(page.url()).pathname !== start, added: added.sort(), removed: removed.sort(), ...(await evidence()) });
		}
		return taps;
	} catch (error) {
		return [...taps, { url: '', navigated: false, added: [], removed: [], failed: (error as Error).message.split('\n')[0]! }];
	} finally {
		await context.close().catch(() => {});
	}
}

const tapsOf = (run: readonly Tap[] | undefined, n: number): Tap[] => Array.from({ length: n }, (_, k) => run?.[k] ?? { url: '', navigated: false, added: [], removed: [], failed: k > 0 && run?.[k - 1]?.failed ? 'an earlier tap could not be made' : 'the page did not open' });

// Rounds of OLD then NEW taken in turn where the first taps differ: five runs a side let a one-sided exact test reach 0.05.
const ROUNDS = 4;

/** Each control tapped once on a freshly loaded page per side and phone; where OLD and NEW differ, rounds of both in turn. */
/** Takes one unit of a stage's work back from an earlier part of a check, or does it and keeps it (continuation.ts). */
export type KeepUnit = <T>(name: string, inputs: unknown, work: () => Promise<T>) => Promise<T>;

export async function observeTouch(browsers: { readonly chromium: Browser; readonly webkit?: Browser }, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, controls: readonly (readonly Target[])[], options: TouchOptions = {}, keep?: KeepUnit): Promise<TouchRow> {
	const wanted = TOUCH_PROFILES.filter((p) => (options.profiles ?? TOUCH_PROFILES.map((x) => x.name)).includes(p.name));
	// The two phones are different browsers: each taps on its own, at the same time.
	const profiles = await Promise.all(wanted.map(async (profile): Promise<TouchRow['profiles'][number]> => {
		const browser = profile.engine === 'webkit' ? browsers.webkit : browsers.chromium;
		if (!browser) throw new Error(`taps on ${profile.label} need WebKit, which this check did not start`);
		const userAgent = devices[profile.device]!.userAgent;
		const viewport = touchViewport(profile.name);
		const env = (side: SideEnv): SideEnv => (side.userAgent ? side : { ...side, userAgent });
		// With `keep` (a route that continues across parts), each control's taps are kept as they finish, inside the same pool.
		const kept = <T>(name: string, targets: readonly Target[], work: () => Promise<T>) => (keep ? keep(`${profile.name}: ${name}`, targets, work) : work());
		const tapAll = (side: SideEnv, name: string, list: readonly (readonly Target[])[]) => pool(list, CONCURRENCY, (targets) => kept(name, targets, () => tapJourney(browser, env(side), route, viewport, targets)));
		const [olds, news] = await Promise.all([tapAll(sides.old, 'old taps', controls), tapAll(sides.new, 'new taps', controls)]);
		const differing = controls.filter((targets, i) => !tapsOf(olds[i], targets.length).every((t, k) => alike(t, tapsOf(news[i], targets.length)[k]!)));
		// Each round taps OLD then NEW straight after it, so both sides meet the same load.
		const rounds = await pool(differing, CONCURRENCY, (targets) => kept('rounds', targets, async () => {
			const out: { old: Tap[]; new: Tap[] }[] = [];
			for (let r = 0; r < ROUNDS; r++) {
				const old = tapsOf(await tapJourney(browser, env(sides.old), route, viewport, targets), targets.length);
				out.push({ old, new: tapsOf(await tapJourney(browser, env(sides.new), route, viewport, targets), targets.length) });
			}
			return out;
		}));
		return {
			profile: profile.name,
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
