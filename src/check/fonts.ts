import type { Page } from 'playwright';
import type { ElementSnapshot } from './types.ts';

interface FontFaceInfo {
	readonly family: string;
	readonly urls: readonly string[];
	readonly weight: string;
	readonly style: string;
	/** The face's unicode-range descriptor as the page states it; empty is every character. */
	readonly range?: string;
}

interface PlatformFont {
	readonly familyName: string;
	readonly isCustomFont: boolean;
	readonly glyphCount: number;
}

/**
 * An init script: the faces a page makes from script (`new FontFace(family, "url(...)")`) remember their family, files and
 * descriptors, which a FontFace does not expose, so a face added to `document.fonts` is told by its file as a stylesheet face is.
 * The constructor stays the page's own (a Proxy keeps its prototype, name and `instanceof`).
 */
export function trackFontFaces(): void {
	const scope = window as unknown as { __mmFontFaces?: WeakMap<FontFace, { family: string; urls: string[]; weight: string; style: string; range: string }>; FontFace?: typeof FontFace };
	if (!scope.FontFace || scope.__mmFontFaces) return;
	const faces = new WeakMap<FontFace, { family: string; urls: string[]; weight: string; style: string; range: string }>();
	Object.defineProperty(scope, '__mmFontFaces', { value: faces });
	scope.FontFace = new Proxy(scope.FontFace, {
		construct(target, args, newTarget) {
			const face = Reflect.construct(target, args, newTarget) as FontFace;
			const [family, source, descriptors] = args as [string, unknown, FontFaceDescriptors | undefined];
			if (typeof source === 'string') {
				const urls = [...source.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)].map((m) => new URL(m[2]!, document.baseURI).href);
				faces.set(face, { family: String(family).trim().replace(/^["']|["']$/g, '').toLowerCase(), urls, weight: String(descriptors?.weight ?? '400'), style: String(descriptors?.style ?? 'normal'), range: String(descriptors?.unicodeRange ?? '') });
			}
			return face;
		},
	});
}

// Runs inside the page: marks the collected elements that have text of their own and lists every @font-face rule.
function markTextElements(indices: number[]) {
	const scope = window as unknown as { __mmElements?: Element[] };
	const unquote = (value: string) => value.trim().replace(/^["']|["']$/g, '').toLowerCase();
	const faces: { family: string; urls: string[]; weight: string; style: string; range: string }[] = [];
	const visit = (rules: CSSRuleList, base: string) => {
		for (const rule of rules) {
			if (rule instanceof CSSFontFaceRule) {
				const src = rule.style.getPropertyValue('src');
				const urls = [...src.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)].map((m) => new URL(m[2]!, base).href);
				faces.push({ family: unquote(rule.style.getPropertyValue('font-family')), urls, weight: rule.style.getPropertyValue('font-weight') || '400', style: rule.style.getPropertyValue('font-style') || 'normal', range: rule.style.getPropertyValue('unicode-range') });
			} else if ('cssRules' in rule) visit((rule as CSSGroupingRule).cssRules, base);
		}
	};
	for (const sheet of document.styleSheets) {
		try {
			visit(sheet.cssRules, sheet.href ?? location.href);
		} catch {}
	}
	const scripted = (window as unknown as { __mmFontFaces?: WeakMap<FontFace, { family: string; urls: string[]; weight: string; style: string; range: string }> }).__mmFontFaces;
	if (scripted) for (const face of document.fonts) {
		const info = scripted.get(face);
		if (info) faces.push(info);
	}
	const elements = indices.map((i, k) => {
		const el = scope.__mmElements![i]!;
		el.setAttribute('data-mm-font', String(k));
		const style = getComputedStyle(el);
		return { families: style.fontFamily.split(',').map(unquote), weight: style.fontWeight, style: style.fontStyle };
	});
	return { faces, elements };
}

function unmark() {
	for (const el of document.querySelectorAll('[data-mm-font]')) el.removeAttribute('data-mm-font');
}

export function weightMatches(range: string, weight: string): boolean {
	const named: Record<string, number> = { normal: 400, bold: 700 };
	const [low, high = low] = range.split(/\s+/).map((part) => named[part] ?? Number(part));
	const w = Number(weight);
	return !Number.isFinite(low) || (w >= low! && w <= high!);
}

/** The code point ranges a unicode-range descriptor names (`U+0-FF, U+131, U+4??`); none when it is empty, which is every character. */
export function unicodeRanges(range: string): [number, number][] {
	return range
		.split(',')
		.map((part) => part.trim().replace(/^u\+/i, ''))
		.filter(Boolean)
		.map((part): [number, number] => {
			if (part.includes('?')) return [parseInt(part.replace(/\?/g, '0'), 16), parseInt(part.replace(/\?/g, 'F'), 16)];
			const [low, high = low] = part.split('-');
			return [parseInt(low!, 16), parseInt(high!, 16)];
		})
		.filter(([low, high]) => Number.isFinite(low) && Number.isFinite(high));
}

/** How many of the text's characters (spaces aside) a face's unicode-range holds; every one when the face states no range. */
export function coverage(text: string, range = ''): number {
	const chars = [...text].filter((c) => c.trim()).map((c) => c.codePointAt(0)!);
	const ranges = unicodeRanges(range);
	return ranges.length ? chars.filter((c) => ranges.some(([low, high]) => c >= low && c <= high)).length : chars.length;
}

// Which web font file renders the text: the first family in the element's stack with a downloaded @font-face that fits its
// weight and style, and of those the one whose unicode-range holds most of the text (a family split by script, as Google
// Fonts serves it, draws Latin text from its Latin face, whichever face the page happens to list first).
function fontFile(element: { families: readonly string[]; weight: string; style: string }, faces: readonly FontFaceInfo[], hashes: ReadonlyMap<string, string>, text = ''): string | undefined {
	for (const family of element.families) {
		const candidates = faces.filter((face) => face.family === family && face.urls.some((url) => hashes.has(url)));
		const fitting = candidates.filter((f) => weightMatches(f.weight, element.weight) && (f.style === 'normal' ? element.style === 'normal' : element.style !== 'normal'));
		const held = (fitting.length ? fitting : candidates).map((f) => ({ f, n: coverage(text, f.range) }));
		const most = Math.max(0, ...held.map((h) => h.n));
		const face = (most > 0 ? held.find((h) => h.n === most)?.f : undefined) ?? fitting[0] ?? candidates[0];
		const url = face?.urls.find((u) => hashes.has(u));
		if (url) return hashes.get(url);
	}
	return undefined;
}

export function fontSignature(fonts: readonly PlatformFont[], file: string | undefined): string {
	return fonts
		.filter((font) => font.glyphCount > 0)
		.sort((a, b) => b.glyphCount - a.glyphCount)
		.map((font) => (font.isCustomFont ? `web font ${font.familyName}${file ? ` (sha256 ${file.slice(0, 12)})` : ''}` : font.familyName))
		.join(' + ');
}

export async function renderedFonts(page: Page, elements: readonly ElementSnapshot[], hashes: ReadonlyMap<string, string>): Promise<ElementSnapshot[]> {
	const indices = elements.flatMap((el, i) => (el.text ? [i] : []));
	if (!indices.length) return [...elements];
	const session = await page.context().newCDPSession(page);
	try {
		const { faces, elements: info } = await page.evaluate(markTextElements, indices);
		await session.send('DOM.enable');
		await session.send('CSS.enable');
		const { root } = await session.send('DOM.getDocument', { depth: 0 });
		const { nodeIds } = await session.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-mm-font]' });
		const out = [...elements];
		// Marked nodes come back in document order, which need not be the snapshot's order (and an element the page
		// replaced since is no longer there), so each node names its own index.
		for (const nodeId of nodeIds) {
			const attributes = ((await session.send('DOM.getAttributes', { nodeId })) as { attributes: string[] }).attributes;
			const k = Number(attributes[attributes.indexOf('data-mm-font') + 1]);
			const i = indices[k];
			if (i === undefined) continue;
			const { fonts } = (await session.send('CSS.getPlatformFontsForNode', { nodeId })) as { fonts: PlatformFont[] };
			const file = fonts.some((f) => f.isCustomFont) ? fontFile(info[k]!, faces, hashes, elements[i]!.text ?? '') : undefined;
			out[i] = { ...out[i]!, font: fontSignature(fonts, file) };
		}
		return out;
	} finally {
		await page.evaluate(unmark).catch(() => {});
		await session.detach().catch(() => {});
	}
}
