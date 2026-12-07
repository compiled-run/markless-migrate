// The rows a list on React state shows only once used (a toast per press), as the old page renders them: the list's control used once on a fresh load, and what it inserted where.
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { openPage } from '../check/browser.ts';
import { finishAnimations } from '../check/capture.ts';
import { loadPage } from '../check/infrastructure.ts';
import { VIEWPORTS } from '../check/types.ts';
import { captureEnv } from './capture-env.ts';
import { markLoaded } from './inside.ts';
import type { CapturedRow } from './react-state.ts';
import { documentWords, newWords } from './reached-words.ts';
import { writeRecording } from './recording-file.ts';

/** A control to use once, by the capture's name for it, and the key its row is recorded under. */
export interface RowControl {
	readonly key: string;
	readonly control: { readonly sig: string; readonly nth: number };
}

export interface RowsCapture {
	readonly route: string;
	readonly rows: readonly CapturedRow[];
	/** The class and id words the document held after a use that it did not hold at load. */
	readonly reached?: readonly string[];
}

/** Uses each control once on a fresh load and records each element it inserted into one the page loaded with; cached by route and controls. */
export async function captureRows(browser: Browser, origin: string, route: string, dir: string, controls: readonly RowControl[]): Promise<RowsCapture> {
	const file = join(dir, `${createHash('sha256').update(`rows:1:${route}|${JSON.stringify(controls)}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as RowsCapture, () => undefined);
	if (cached?.route === route) return cached;
	const rows: CapturedRow[] = [];
	const reached = new Set<string>();
	for (const { key, control } of controls) {
		const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
		try {
			await loadPage(page, new URL(route, origin).href);
			await page.waitForTimeout(300);
			await finishAnimations(page).catch(() => {});
			const atLoad = await documentWords(page);
			await markLoaded(page);
			const handle = (
				await page.evaluateHandle(([sig, nth]) => {
					const w = window as unknown as { __mmLoadSig: Map<Element, [string, number]> };
					for (const [el, [s, n]] of w.__mmLoadSig) if (s === sig && n === nth) return el;
					return null;
				}, [control.sig, control.nth] as const)
			).asElement();
			if (!handle || !(await handle.click({ timeout: 2000 }).then(() => true, () => false))) continue;
			await page.waitForTimeout(300);
			await finishAnimations(page).catch(() => {});
			const inserted = await page.evaluate(() => {
				const w = window as unknown as { __mmLoadSig: Map<Element, [string, number]> };
				const place = (el: Element) => {
					const [sig, nth] = w.__mmLoadSig.get(el)!;
					return { sig, nth };
				};
				const out: { html: string; parent: { sig: string; nth: number }; before: { sig: string; nth: number } | null }[] = [];
				for (const el of document.body.querySelectorAll('*')) {
					if (w.__mmLoadSig.has(el) || !el.parentElement || !w.__mmLoadSig.has(el.parentElement)) continue;
					let next = el.nextElementSibling;
					while (next && !w.__mmLoadSig.has(next)) next = next.nextElementSibling;
					out.push({ html: el.outerHTML, parent: place(el.parentElement), before: next ? place(next) : null });
				}
				return out;
			});
			rows.push({ key, inserted });
			for (const word of newWords(atLoad, await documentWords(page))) reached.add(word);
		} finally {
			await context.close().catch(() => {});
		}
	}
	const capture: RowsCapture = { route, rows, ...(reached.size ? { reached: [...reached] } : {}) };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}
