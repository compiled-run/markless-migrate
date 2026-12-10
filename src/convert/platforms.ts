// Text the original writes by the visitor's platform (a shortcut shown as "Cmd+O" on a Mac and "Ctrl+O" elsewhere): the page
// loaded as each platform says it is, the words that differ between them, and the port's text written for each, chosen before
// the first paint. Recorded only for routes whose code reads the platform (src/source/platform.ts).
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { openPage } from '../check/browser.ts';
import { finishAnimations, settle } from '../check/capture.ts';
import { loadPage } from '../check/infrastructure.ts';
import { VIEWPORTS } from '../check/types.ts';
import { captureEnv } from './capture-env.ts';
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
	/** The page's text nodes, in document order, as loaded on the machine convert ran on (unpinned). */
	readonly host: readonly string[];
	/** The same, loaded as each pinned platform. */
	readonly pinned: readonly { readonly platform: string; readonly texts: readonly string[] }[];
}

/** The text nodes of a document's body, in document order, whitespace collapsed, empty ones left out. */
export function bodyTexts(html: string): string[] {
	const out: string[] = [];
	const visit = (n: Node) => {
		if (n.nodeName === '#text') {
			const t = (n as { value: string }).value.replace(/\s+/g, ' ').trim();
			if (t) out.push(t);
			return;
		}
		if (!isElement(n) || n.tagName === 'script' || n.tagName === 'style' || n.tagName === 'template') return;
		for (const c of childrenOf(n)) visit(c);
	};
	visit(body(parseDocument(html)));
	return out;
}

/** Recorder: the route loaded at the desktop width as the machine convert runs on, then as each pinned platform. */
export async function capturePlatforms(browser: Browser, origin: string, route: string, dir: string): Promise<PlatformCapture> {
	const file = join(dir, `${createHash('sha256').update(`platforms:${route}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as PlatformCapture, () => undefined);
	if (cached && cached.route === route) return cached;
	const desktop = VIEWPORTS.find((v) => !v.isMobile)!;
	const load = async (pinned?: PinnedPlatform): Promise<string[]> => {
		const { context, page } = await openPage(browser, captureEnv(origin, pinned ? { userAgent: pinned.userAgent } : {}), desktop);
		try {
			if (pinned) await context.addInitScript(pinPlatform, { platform: pinned.platform, ...(pinned.uaPlatform ? { uaPlatform: pinned.uaPlatform } : {}), mobile: pinned.mobile });
			await loadPage(page, new URL(route, origin).href);
			await settle(page);
			await finishAnimations(page);
			return bodyTexts(await page.evaluate(() => `<!DOCTYPE html>${document.documentElement.outerHTML}`));
		} finally {
			await context.close().catch(() => {});
		}
	};
	const host = await load();
	const pinned: { platform: string; texts: string[] }[] = [];
	for (const p of PINNED) pinned.push({ platform: p.platform, texts: await load(p) });
	const capture: PlatformCapture = { route, host, pinned };
	await writeRecording(file, `${JSON.stringify(capture)}\n`);
	return capture;
}
