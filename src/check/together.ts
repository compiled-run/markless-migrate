// Reads and marks a step makes in the page at the same moment, sent in one round trip instead of one each.
import type { Page } from 'playwright';

/** A self-contained page function (as page.evaluate takes), its argument, and what its own call's `.catch` gave. */
export type Part = readonly [fn: (arg: never) => unknown, arg: unknown, fallback: unknown];

/**
 * Runs each part in the page, in order, in one evaluate; a part that throws gives its fallback. When the evaluate as a whole
 * fails (the page navigated meanwhile), each part is sent again on its own, as it was before they were joined.
 */
export async function together(page: Page, parts: readonly Part[]): Promise<unknown[]> {
	if (!parts.length) return [];
	const calls = parts.map(([fn, arg]) => `[${fn.toString()}, ${arg === undefined ? 'undefined' : JSON.stringify(arg)}]`).join(',\n');
	const source = `(async () => {
		const out = [];
		for (const [fn, arg] of [${calls}]) {
			try { out.push({ ok: true, value: await fn(arg) }); } catch { out.push({ ok: false }); }
		}
		return out;
	})()`;
	const joined = await page.evaluate(source).catch(() => undefined) as { ok: boolean; value?: unknown }[] | undefined;
	if (joined) return joined.map((r, i) => (r.ok ? r.value : parts[i]![2]));
	const out: unknown[] = [];
	for (const [fn, arg, fallback] of parts) out.push(await page.evaluate(fn as (arg: unknown) => unknown, arg).catch(() => fallback));
	return out;
}
