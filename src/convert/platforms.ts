// Text the original writes by the visitor's platform (a shortcut shown as "Cmd+O" on a Mac and "Ctrl+O" elsewhere): the page
// loaded as each platform says it is, the words that differ between them, and the port's text written for each, chosen before
// the first paint. Recorded only for routes whose code reads the platform (src/source/platform.ts).
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { openPage } from '../check/browser.ts';
import { finishAnimations, settle } from '../check/capture.ts';
import { loadPage } from '../check/infrastructure.ts';
import { VIEWPORTS } from '../check/types.ts';
import { captureEnv } from './capture-env.ts';
import { loadWithout, replaySteps, stepsOf, viewportOf, type DeclaredState } from './declared-states.ts';
import { PLATFORM_TEXT_ATTRIBUTES } from './platform-text.ts';
import { body, childrenOf, isElement, parseDocument, type Node } from './dom.ts';
import { writeRecording } from './recording-file.ts';

/** A platform the page is loaded as: what `navigator.platform`, the user agent and `navigator.userAgentData` say. */
export interface PinnedPlatform {
	readonly platform: string;
	readonly userAgent: string;
	/** `navigator.userAgentData.platform`; a browser without userAgentData (Safari) has none. */
	readonly uaPlatform?: string;
	readonly mobile: boolean;
}

const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0';
/** The platforms a route is loaded as: a Mac, Windows, Linux and an iPhone (which pages that test for Apple count with the Mac). */
export const PINNED: readonly PinnedPlatform[] = [
	{ platform: 'MacIntel', userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME} Safari/537.36`, uaPlatform: 'macOS', mobile: false },
	{ platform: 'Win32', userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36`, uaPlatform: 'Windows', mobile: false },
	{ platform: 'Linux x86_64', userAgent: `Mozilla/5.0 (X11; Linux x86_64) ${CHROME} Safari/537.36`, uaPlatform: 'Linux', mobile: false },
	{ platform: 'iPhone', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', mobile: true },
];

/** In the page, before its scripts: the platform it reads is the pinned one. */
export function pinPlatform(pinned: { platform: string; uaPlatform?: string; mobile: boolean }): void {
	const nav = Object.getPrototypeOf(navigator) as Navigator;
	Object.defineProperty(nav, 'platform', { get: () => pinned.platform, configurable: true });
	const data = pinned.uaPlatform === undefined ? undefined : { platform: pinned.uaPlatform, mobile: pinned.mobile, brands: [], getHighEntropyValues: async () => ({ platform: pinned.uaPlatform, mobile: pinned.mobile }) };
	Object.defineProperty(nav, 'userAgentData', { get: () => data, configurable: true });
}

export interface PlatformCapture {
	readonly route: string;
	/** The page's texts (platformTexts), loaded as each pinned platform. */
	readonly pinned: readonly { readonly platform: string; readonly texts: readonly string[] }[];
	/** Each declared state's texts, reached under the platforms standing for the classes the loads fell into (a Mac and Windows always among them). */
	readonly states: readonly { readonly platform: string; readonly states: readonly { readonly name: string; readonly texts: readonly string[] }[] }[];
}

/**
 * A document's texts in document order: each text node of its body, whitespace collapsed, and each text-bearing attribute's
 * value (platform-text.ts PLATFORM_TEXT_ATTRIBUTES) where it stands, empty ones left out.
 */
export function platformTexts(html: string): string[] {
	const out: string[] = [];
	const visit = (n: Node) => {
		if (n.nodeName === '#text') {
			const t = (n as { value: string }).value.replace(/\s+/g, ' ').trim();
			if (t) out.push(t);
			return;
		}
		if (!isElement(n) || n.tagName === 'script' || n.tagName === 'style' || n.tagName === 'template') return;
		for (const a of n.attrs) if (PLATFORM_TEXT_ATTRIBUTES.has(a.name) && a.value.trim()) out.push(a.value);
		for (const c of childrenOf(n)) visit(c);
	};
	visit(body(parseDocument(html)));
	return out;
}

/**
 * Recorder: the route loaded at the desktop width as each pinned platform, then each declared state on it reached under
 * one platform of each class the loads fell into (a Mac and Windows always among them), so text a state reveals (a
 * tool's panel) is seen by platform too. A state whose steps fail under a platform is left out for that platform.
 */
export async function capturePlatforms(browser: Browser, origin: string, route: string, dir: string, states: readonly DeclaredState[], declared: readonly DeclaredState[]): Promise<PlatformCapture> {
	const file = join(dir, `${createHash('sha256').update(`platforms:${route}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as PlatformCapture, () => undefined);
	if (cached && cached.route === route) return cached;
	const url = new URL(route, origin).href;
	const open = async (pinned: PinnedPlatform, state?: DeclaredState) => {
		const opened = await openPage(browser, captureEnv(origin, { userAgent: pinned.userAgent }), state ? viewportOf(state) : VIEWPORTS.find((v) => !v.isMobile)!);
		await opened.context.addInitScript(pinPlatform, { platform: pinned.platform, ...(pinned.uaPlatform ? { uaPlatform: pinned.uaPlatform } : {}), mobile: pinned.mobile });
		await loadWithout(opened.context, state);
		return opened;
	};
	const textsOf = async (page: Page) => {
		await settle(page);
		await finishAnimations(page);
		return platformTexts(await page.evaluate(() => `<!DOCTYPE html>${document.documentElement.outerHTML}`));
	};
	const pinned: { platform: string; texts: string[] }[] = [];
	for (const p of PINNED) {
		const { context, page } = await open(p);
		try {
			await loadPage(page, url);
			pinned.push({ platform: p.platform, texts: await textsOf(page) });
		} finally {
			await context.close().catch(() => {});
		}
	}
	const standing: PinnedPlatform[] = [];
	for (const p of PINNED) {
		const texts = JSON.stringify(pinned.find((x) => x.platform === p.platform)!.texts);
		const always = p.platform === 'MacIntel' || p.platform === 'Win32';
		if (always || !standing.some((s) => JSON.stringify(pinned.find((x) => x.platform === s.platform)!.texts) === texts)) standing.push(p);
	}
	const byPlatform: { platform: string; states: { name: string; texts: string[] }[] }[] = [];
	for (const p of standing) {
		const reached: { name: string; texts: string[] }[] = [];
		for (const state of states) {
			const { context, page } = await open(p, state);
			try {
				await loadPage(page, url);
				await replaySteps(page, `platform ${p.platform}, declared state "${state.name}"`, [...(state.after !== undefined ? stepsOf(state.after, declared) : []), ...state.steps]);
				reached.push({ name: state.name, texts: await textsOf(page) });
			} catch {
				// Left out for this platform: the classes then compare it nowhere.
			} finally {
				await context.close().catch(() => {});
			}
		}
		byPlatform.push({ platform: p.platform, states: reached });
	}
	const capture: PlatformCapture = { route, pinned, states: byPlatform };
	await writeRecording(file, `${JSON.stringify(capture)}\n`);
	return capture;
}
