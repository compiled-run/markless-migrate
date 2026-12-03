// Where an element a state inserted sits relative to the page as loaded, counted as a dependent's `held` counts children.
import type { Page } from 'playwright';
import type { InsideAt } from './reveal.ts';

/** Records each element's signature, occurrence and children as the page is now, for `insideOf`. */
export async function markLoaded(page: Page): Promise<void> {
	await page.evaluate(() => {
		const w = window as unknown as { __mmLoadSig: Map<Element, [string, number]>; __mmLoadKids: Map<Element, Element[]> };
		const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
		const counts = new Map<string, number>();
		w.__mmLoadSig = new Map();
		w.__mmLoadKids = new Map([[document.body, [...document.body.children]]]);
		for (const el of document.body.querySelectorAll('*')) {
			w.__mmLoadKids.set(el, [...el.children]);
			if (el.closest('template')) continue;
			const sig = sigOf(el);
			const n = counts.get(sig) ?? 0;
			counts.set(sig, n + 1);
			w.__mmLoadSig.set(el, [sig, n]);
		}
	});
}

/** Where each element `pick` returns sits in what was inserted since `markLoaded`; null for a loaded one or one at the end of the body. */
export async function insideOf<A>(page: Page, pick: (arg: A) => Element[], arg: A): Promise<(InsideAt | null)[]> {
	const handle = await page.evaluateHandle(pick, arg as never);
	try {
		return await handle.evaluate((els: Element[]) => {
			const w = window as unknown as { __mmLoadSig: Map<Element, [string, number]> };
			return els.map((el) => {
				if (w.__mmLoadSig.has(el)) return null;
				const path: number[] = [];
				let node = el;
				while (node.parentElement && node.parentElement !== document.body && !w.__mmLoadSig.has(node.parentElement)) {
					path.unshift([...node.parentElement.children].indexOf(node));
					node = node.parentElement;
				}
				const holder = node.parentElement;
				if (!holder || holder === document.body) return null;
				const [sig, nth] = w.__mmLoadSig.get(holder)!;
				const kids = [...holder.children].filter((c) => !c.closest('template, [data-mm-layer]'));
				return { holder: { sig, nth }, child: kids.indexOf(node), path, tag: el.tagName.toLowerCase() };
			});
		});
	} finally {
		await handle.dispose().catch(() => {});
	}
}
