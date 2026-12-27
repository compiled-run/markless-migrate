import { sameContentType } from './assets.ts';
import { PNG } from 'pngjs';
import { embedFailures } from './embeds.ts';
import { loopFailures } from './loops.ts';
import { imageLoading } from './image-loading.ts';
import { embedCandidate, embedImageCandidate, markupCandidate, responsiveImageCandidate, responsiveRegionsCandidate, runtimeCandidate, unshownLazyCandidate, storageOwner } from './automatic.ts';
import { compareA11y } from './a11y.ts';
import { isClock, maskClocks } from './clock.ts';
import { HINTS, seoHint } from './hints.ts';
import { failureElements, failureOccurrence, forgetLocated } from './locate.ts';
import { compareI18n } from './i18n.ts';
import { describe, matchElements } from './match.ts';
import { compareNetwork, contractLines } from './network.ts';
import type { ClientFact, NondeterminismFact } from './source-facts.ts';
import { at as sourceAt } from './source-facts.ts';
import { diffFields, diffLines, drawsAtRandom, fieldTemplates, lineTemplates, pixelNoiseLoads, type LineDiff } from './noise.ts';
import type { AssetRecord, Box, Dimension, ElementSnapshot, Failure, HttpCapture, NoiseReport, PageCapture, RouteCapture, RouteResult, ScriptWeight, Shot } from './types.ts';
import { DIMENSIONS } from './types.ts';
import { compareWithNoise, identicalShots, visuallyDifferent } from './visual.ts';
import { storageFailure } from './storage.ts';
import { samePath } from './svg-path.ts';
import { residueFailures } from './residue.ts';
import { isSelfUrl, originIn, ownOrigins, selfPath } from './self-url-fields.ts';

const LIMIT = 20;
// lang and dir are compared as internationalisation, not SEO.
const LOCALE_KEYS = new Set(['html:lang', 'html:dir']);
// font-family names are compared by the font files that render, so generated family names do not differ.
const RENDERED_ELSEWHERE = new Set(['font-family']);
const WEIGHT_SLACK_BYTES = 1024;
// Measured on the Next fixture: run-at-load bytes of one build moved by 2,016 bytes (1.07%) between loads that two OLD loads did not see.
const EXECUTED_SLACK_RATIO = 0.02;

export interface Probe {
	readonly status: number;
	readonly contentType: string;
}

export function uniqueAssets(capture: RouteCapture): AssetRecord[] {
	const seen = new Map<string, AssetRecord>();
	for (const page of Object.values(capture.pages)) for (const asset of page.assets) if (!seen.has(asset.url)) seen.set(asset.url, asset);
	return [...seen.values()];
}

// Same-origin, unfingerprinted OLD assets the NEW page did not request itself, so the runner must fetch them.
export function assetsToProbe(oldA: RouteCapture, next: RouteCapture): string[] {
	const requested = new Set(uniqueAssets(next).map((a) => a.url));
	return uniqueAssets(oldA)
		.filter((a) => a.url.startsWith('/') && !a.fingerprinted && !requested.has(a.url))
		.map((a) => a.url);
}

function fmt(value: string | undefined): string {
	return value === undefined ? '(absent)' : JSON.stringify(value);
}

// How many identical lines come before this one, so the failure can name the right one of several elements written alike.
const occurrence = (lines: readonly string[] | undefined, index: number | undefined) => (lines && index !== undefined ? lines.slice(0, index).filter((l) => l === lines[index]).length : undefined);

function lineFailures(route: string, dimension: Dimension, check: string, viewport: string, diff: LineDiff, hint: string, lines?: { readonly old: readonly string[]; readonly new: readonly string[] }, automatic?: (expected: string, actual: string) => Failure['automatic']): Failure[] {
	const out: Failure[] = [];
	const note = (f: Failure, old?: number, next?: number) => {
		const o = occurrence(lines?.old, old);
		const n = occurrence(lines?.new, next);
		if (o || n) failureOccurrence.set(f, { ...(o !== undefined ? { old: o } : {}), ...(n !== undefined ? { new: n } : {}) });
		out.push(f);
	};
	diff.changed.forEach((c, k) => note({ route, dimension, check, viewport, expected: c.expected, actual: c.actual, hint }, diff.at?.changed[k]?.expected, diff.at?.changed[k]?.actual));
	diff.missing.forEach((line, k) => {
		const auto = automatic?.(line, '(absent)');
		note({ route, dimension, check, viewport, expected: line, actual: '(absent)', hint, ...(auto ? { automatic: auto } : {}) }, diff.at?.missing[k]);
	});
	diff.unexpected.forEach((line, k) => note({ route, dimension, check, viewport, expected: '(absent)', actual: line, hint }, undefined, diff.at?.unexpected[k]));
	return out;
}

function overlaps(a: Box, b: Box): boolean {
	return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function noisyTextBoxes(a: readonly ElementSnapshot[], others: readonly (readonly ElementSnapshot[])[]): Box[] {
	const boxes: Box[] = [];
	for (const b of others) {
		for (const [i, j] of matchElements(a, b)) {
			if (a[i]!.text !== b[j]!.text || a[i]!.name !== b[j]!.name) boxes.push(a[i]!.box, b[j]!.box);
		}
	}
	return boxes;
}

// Where both pages show a clock at another reading: its glyphs differ, the clock does not.
function clockBoxes(a: readonly ElementSnapshot[], n: readonly ElementSnapshot[]): Box[] {
	return [...matchElements(a, n)].flatMap(([i, j]) => (isClock(a[i]!.text) && isClock(n[j]!.text) && a[i]!.text !== n[j]!.text ? [a[i]!.box, n[j]!.box] : []));
}

// Per element of the first OLD load: the properties that differed in any other OLD load. Elements some load lacked are absent.
export function noisyStyles(a: readonly ElementSnapshot[], others: readonly (readonly ElementSnapshot[])[]): Map<number, Set<string>> {
	const noisy = new Map<number, Set<string>>(a.map((_, i) => [i, new Set<string>()]));
	for (const b of others) {
		const pairs = matchElements(a, b);
		for (const i of [...noisy.keys()]) {
			const j = pairs.get(i);
			if (j === undefined) {
				noisy.delete(i);
				continue;
			}
			const sa = a[i]!.style;
			const sb = b[j]!.style;
			for (const prop of Object.keys(sa)) if (sa[prop] !== sb[prop]) noisy.get(i)!.add(prop);
		}
	}
	return noisy;
}

// The font of an element's text, or, when its text sits in child elements (a span inside a button), of the first descendant with text.
function textFont(elements: readonly ElementSnapshot[], el: ElementSnapshot): string | undefined {
	if (el.font || !el.chain) return el.font;
	return elements.find((e) => e.font && e.chain?.startsWith(`${el.chain}>`))?.font;
}

// The words a font check is about: the element's own visible text before its accessible name (sr-only "Go to page 1" plus "1" reads "Go to page 11").
const describeText = (el: ElementSnapshot) => describe(el.text ? { ...el, name: el.text } : el);

export function fontFailures(route: string, viewport: string, oldA: PageCapture, others: readonly PageCapture[], next: PageCapture): Failure[] {
	const stable = new Set(oldA.elements.map((_, i) => i));
	for (const other of others) {
		const pairs = matchElements(oldA.elements, other.elements);
		for (const i of stable) if (oldA.elements[i]!.font !== other.elements[pairs.get(i) ?? -1]?.font) stable.delete(i);
	}
	const groups = new Map<string, { expected: string; actual: string; elements: ElementSnapshot[] }>();
	for (const [i, j] of matchElements(oldA.elements, next.elements)) {
		const expected = oldA.elements[i]!;
		const font = textFont(next.elements, next.elements[j]!);
		if (!stable.has(i) || !expected.font || expected.font === font) continue;
		const actual = font ?? '(no text)';
		const key = `${expected.font}\n${actual}`;
		const group = groups.get(key) ?? { expected: expected.font, actual, elements: [] };
		group.elements.push(expected);
		groups.set(key, group);
	}
	return [...groups.values()].slice(0, LIMIT).map((g) => {
		const failure: Failure = {
			route,
			dimension: 'assets',
			check: `rendered font of ${describeText(g.elements[0]!)}${g.elements.length > 1 ? ` and ${g.elements.length - 1} more elements` : ''}`,
			viewport,
			expected: g.expected,
			actual: g.actual,
			hint: HINTS.fonts,
		};
		failureElements.set(failure, { old: g.elements[0]! });
		return failure;
	});
}

/** The OLD element and properties behind each default computed-style failure, so the runner can name the rule. */
export const cssTargets = new WeakMap<Failure, { element: ElementSnapshot; props: readonly string[] }>();

/** Once a route is checked, its failures no longer need the page elements registered for them. */
export function forgetFailures(failures: readonly Failure[]): void {
	for (const f of failures) cssTargets.delete(f);
	forgetLocated(failures);
}

function cssFailures(route: string, viewport: string, oldA: PageCapture, others: readonly PageCapture[], next: PageCapture): Failure[] {
	const noisy = noisyStyles(oldA.elements, others.map((o) => o.elements));
	const failures: Failure[] = [];
	let extra = 0;
	for (const [i, j] of matchElements(oldA.elements, next.elements)) {
		const skip = noisy.get(i);
		if (!skip) continue;
		const expected = oldA.elements[i]!;
		const actual = next.elements[j]!;
		// A margin that differs while the element sits in the same box is written another way, not laid out another way (a flex gap or a parent's padding giving the same place): where it sits is compared by its box and the screenshot.
		const sameBox = Boolean(expected.box && actual.box) && ['x', 'y', 'width', 'height'].every((k) => Math.abs(expected.box![k as 'x'] - actual.box![k as 'x']) <= 1);
		const props = Object.keys(expected.style).filter((prop) => !skip.has(prop) && !RENDERED_ELSEWHERE.has(prop) && expected.style[prop] !== actual.style[prop] && !(sameBox && /^margin(-|$)/.test(prop)) && !(prop === 'd' && samePath(expected.style[prop]!, actual.style[prop] ?? '')));
		if (!props.length) continue;
		if (failures.length >= LIMIT) {
			extra++;
			continue;
		}
		const failure: Failure = {
			route,
			dimension: 'css',
			check: `computed style of ${describe(expected)}`,
			viewport,
			expected: props.map((p) => `${p}: ${expected.style[p]}`).join('; '),
			actual: props.map((p) => `${p}: ${actual.style[p] ?? '(unset)'}`).join('; '),
			hint: HINTS.css,
		};
		cssTargets.set(failure, { element: expected, props });
		failureElements.set(failure, { old: expected, new: actual });
		failures.push(failure);
	}
	if (extra) failures.push({ route, dimension: 'css', check: 'computed styles', viewport, expected: '', actual: `${extra} more elements differ`, hint: HINTS.css });
	return failures;
}

/** Elements whose text still changed between OLD loads, and why; with freezing on, what is left comes from the server or from timers. */
export function noiseReport(olds: readonly RouteCapture[], frozen: boolean, sources: readonly NondeterminismFact[] = []): NoiseReport {
	const [oldA, ...others] = olds;
	const found = new Map<string, { viewports: string[]; why: string }>();
	const unpinned = sources.filter((s) => s.side !== 'client').slice(0, 3);
	const suspects = unpinned.length ? `; sources the old app's code has that freezing cannot reach: ${unpinned.map((s) => `${sourceAt(s)} (${s.what ?? s.kind})`).join(', ')}` : '';
	const why = frozen
		? `changed between OLD loads although the browser clock, randomness, timezone and locale were frozen and trackers blocked, so it comes from the server (time, data, an experiment) or from a timer${suspects}; the noise baseline allows it to vary only where the OLD loads differed`
		: 'changed between OLD loads with freezing off; the noise baseline allows it to vary only where the OLD loads differed';
	// The second load, with the drawn seed, is read last: what only it changed the page drew at random.
	const drawnLoad = others.length > 1 ? others[0] : undefined;
	const drawn = 'drew it at random: it changed only with another seed for Math.random and crypto, so it is compared by its shape (where it is written, its character classes and length), and the port must draw it anew too';
	for (const [viewport, a] of Object.entries(oldA?.pages ?? {})) {
		for (const other of drawnLoad ? [...others.slice(1), drawnLoad] : others) {
			const b = other.pages[viewport];
			if (!b) continue;
			for (const [i, j] of matchElements(a.elements, b.elements)) {
				if (a.elements[i]!.text === b.elements[j]!.text && a.elements[i]!.name === b.elements[j]!.name) continue;
				const element = describe(a.elements[i]!);
				const entry = found.get(element) ?? { viewports: [], why: other === drawnLoad ? drawn : why };
				if (!entry.viewports.includes(viewport)) entry.viewports.push(viewport);
				found.set(element, entry);
			}
		}
	}
	const blocked: Record<string, number> = {};
	for (const page of Object.values(oldA?.pages ?? {}).slice(0, 1)) for (const [host, n] of Object.entries(page.blocked ?? {})) blocked[host] = (blocked[host] ?? 0) + n;
	return { noisy: [...found].map(([element, e]) => ({ viewport: e.viewports.join(', '), element, why: e.why })), blocked };
}

/** Every old load answered the route itself and its page then moved to one address in the browser, where the new server's redirects end. */
export function movedInBrowser(olds: readonly HttpCapture[], next: HttpCapture, landings: readonly string[]): boolean {
	const answered = (c: HttpCapture) => c.chain.length === 1 && c.status >= 200 && c.status < 300;
	const target = landings[0];
	if (!target || !olds.every(answered) || landings.some((l) => l !== target) || target === olds[0]!.chain[0]!.url) return false;
	const last = next.chain.at(-1)!;
	return next.chain.length > 1 && next.chain.slice(0, -1).every((hop) => hop.status >= 300 && hop.status < 400) && last.url === target && last.status === olds[0]!.status && next.contentType === olds[0]!.contentType;
}

/** Status, redirect chain and content type; what varied between OLD loads may vary. */
export function httpFailures(route: string, olds: readonly HttpCapture[], next: HttpCapture, landed?: { readonly olds: readonly string[] }): Failure[] {
	const failures: Failure[] = [];
	// A single-page app moves to its address in the browser as it loads (a router writing its default search); a server-rendered port redirects there: the same answer.
	if (landed && movedInBrowser(olds, next, landed.olds)) return failures;
	const oldA = olds[0]!;
	const others = olds.length > 1 ? olds.slice(1) : [oldA];
	const chain = (c: HttpCapture) => Object.fromEntries(c.chain.map((hop, i) => [`hop ${i + 1}`, `${hop.status} ${hop.url}`]));
	for (const d of diffFields(fieldTemplates(chain(oldA), ...others.map(chain)), chain(next))) {
		const last = d.key === `hop ${oldA.chain.length}` && oldA.chain.length === next.chain.length;
		failures.push({ route, dimension: 'http', check: last ? 'status' : `redirect chain ${d.key}`, expected: d.expected ?? '(absent)', actual: d.actual ?? '(absent)', hint: last ? HINTS.status : HINTS.redirects });
	}
	if (others.every((o) => o.contentType === oldA.contentType) && oldA.contentType !== next.contentType) {
		failures.push({ route, dimension: 'http', check: 'content-type', expected: oldA.contentType, actual: next.contentType, hint: HINTS.contentType });
	}
	return failures;
}

/** The most JavaScript the new page may download or run at load: the first old load's, plus the spread between the old loads, plus the slack. */
export function weightAllowed(olds: readonly RouteCapture[], key: 'downloaded' | 'executed'): number {
	const oldA = olds[0]!;
	const desktop = Object.keys(oldA.pages)[0]!;
	const wa = oldA.pages[desktop]!.weight;
	const others = olds.length > 1 ? olds.slice(1) : [oldA];
	const slack = key === 'executed' ? Math.max(WEIGHT_SLACK_BYTES, Math.round(wa[key] * EXECUTED_SLACK_RATIO)) : WEIGHT_SLACK_BYTES;
	return wa[key] + Math.max(...others.map((o) => Math.abs(wa[key] - o.pages[desktop]!.weight[key]))) + slack;
}

/** The new page downloading or running more JavaScript at load than the old one allows; scripts are told apart by what they hold, not by their names. */
export function weightFailures(route: string, olds: readonly RouteCapture[], next: RouteCapture): Failure[] {
	const failures: Failure[] = [];
	const desktop = Object.keys(olds[0]!.pages)[0]!;
	const wa = olds[0]!.pages[desktop]!.weight;
	const wn = next.pages[desktop]?.weight ?? { downloaded: 0, source: 0, executed: 0, scripts: [] };
	for (const key of ['downloaded', 'executed'] as const) {
		const allowed = weightAllowed(olds, key);
		if (wn[key] > allowed) {
			const size = (s: ScriptWeight) => (key === 'downloaded' ? s.bytes : s.executed);
			const same = (a: ScriptWeight, b: ScriptWeight) => (a.content && b.content ? a.content === b.content : a.url === b.url);
			const only = wn.scripts.filter((s) => !wa.scripts.some((o) => same(o, s))).sort((x, y) => size(y) - size(x)).slice(0, 3);
			const more = wn.scripts.flatMap((s) => {
				const o = wa.scripts.find((x) => same(x, s));
				return o && size(s) > size(o) ? [{ url: s.url, by: size(s) - size(o) }] : [];
			}).sort((x, y) => y.by - x.by).slice(0, 3);
			failures.push({
				route,
				dimension: 'weight',
				check: key === 'downloaded' ? 'JavaScript downloaded' : 'JavaScript run at load',
				expected: `at most ${allowed} bytes (old: ${wa[key]})`,
				actual: `${wn[key]} bytes${only.length ? `; new-only scripts: ${only.map((s) => `${s.url} (${size(s)} B)`).join(', ')}` : ''}${more.length ? `; ${key === 'downloaded' ? 'downloaded' : 'ran'} more of: ${more.map((m) => `${m.url} (+${m.by} B)`).join(', ')}` : ''}`,
				hint: HINTS.weight,
			});
		}
	}
	return failures;
}

/** Some viewport's accessibility tree, visible text or head holds a value the OLD loads drew at random (noise.ts drawsAtRandom): the port is then loaded with the drawn seed too. */
export function drawsAtRandomOn(olds: readonly RouteCapture[]): boolean {
	const [oldA, ...others] = olds;
	const seo = (page: PageCapture) => Object.entries(page.seo).map(([key, value]) => `${key} ${value}`);
	return Object.entries(oldA?.pages ?? {}).some(([viewport, a]) => {
		const bs = others.map((o) => o.pages[viewport]);
		if (bs.some((b) => !b)) return false;
		return [(p: PageCapture) => maskClocks(p.aria), (p: PageCapture) => maskClocks(p.text), seo].some((read) => drawsAtRandom(read(a), ...bs.map((b) => read(b!))));
	});
}

/** `drawn`: the port loaded again with the drawn seed, when the old loads drew values at random; such a value the port writes the same both times is red. */
export function compareRoute(route: string, olds: readonly RouteCapture[], next: RouteCapture, probes: ReadonlyMap<string, Probe>, clients: readonly ClientFact[] = [], drawn?: RouteCapture): RouteResult {
	const oldA = olds[0]!;
	const others = olds.length > 1 ? olds.slice(1) : [oldA];
	// Pixels and styles vary as noise only where loads with the shared seed differ: a canvas drawn at random stays compared.
	const steady = pixelNoiseLoads(olds).length ? pixelNoiseLoads(olds) : [oldA];
	const failures: Failure[] = [];
	const visualDiffs: { viewport: string; png: Buffer }[] = [];
	const shots: Shot[] = [];

	failures.push(...httpFailures(route, olds.map((o) => o.http), next.http, { olds: olds.flatMap((o) => Object.values(o.pages).map((p) => p.finalUrl)) }));
	failures.push(...residueFailures(route, Object.values(next.pages)[0]));

	for (const [viewport, a] of Object.entries(oldA.pages)) {
		const bs = others.map((o) => o.pages[viewport]!);
		const still = steady.map((o) => o.pages[viewport]!);
		const n = next.pages[viewport];
		const d = drawn?.pages[viewport];
		if (!n) continue;
		// A clock is compared by being there, not by its reading.
		const [aria, text] = [maskClocks(a.aria), maskClocks(a.text)];
		failures.push(...lineFailures(route, 'rendered', 'accessibility tree', viewport, diffLines(lineTemplates(aria, ...bs.map((b) => maskClocks(b.aria))), maskClocks(n.aria), d && maskClocks(d.aria)), HINTS.aria, { old: aria, new: maskClocks(n.aria) }, (line, actual) => markupCandidate(line, actual, a, n)).slice(0, LIMIT));
		failures.push(...lineFailures(route, 'rendered', 'visible text', viewport, diffLines(lineTemplates(text, ...bs.map((b) => maskClocks(b.text))), maskClocks(n.text), d && maskClocks(d.text)), HINTS.text, { old: text, new: maskClocks(n.text) }).slice(0, LIMIT));

		const diff = identicalShots(a.screenshot, n.screenshot) ?? compareWithNoise(a.screenshot, n.screenshot, still.map((b) => b.screenshot), [...noisyTextBoxes(a.elements, bs.map((b) => b.elements)), ...clockBoxes(a.elements, n.elements)]);
		shots.push({ label: viewport, viewport, old: a.screenshot, new: n.screenshot, diff: diff.png, regions: visuallyDifferent(diff) ? diff.regions : [], ok: !visuallyDifferent(diff) });
		if (visuallyDifferent(diff)) {
			const r = diff.region;
			const band = r && { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 24) };
			const nearest = band ? n.elements.filter((el) => overlaps(el.box, band)).sort((x, y) => x.box.width * x.box.height - y.box.width * y.box.height).slice(0, 2) : [];
			const near = nearest.map(describe);
			const where = r ? `${diff.differing} pixels (${((diff.differing / diff.area) * 100).toFixed(2)}%) differ in x=${r.x}..${r.x + r.width}, y=${r.y}..${r.y + r.height}, first near ${near.join(', ') || 'no element'}` : 'no pixel differs in the shared area';
			if (diff.sizeMismatch) {
				failures.push({ route, dimension: 'visual', check: 'page size', viewport, expected: diff.sizeMismatch.expected, actual: `${diff.sizeMismatch.actual}; ${where}`, hint: HINTS.visualSize });
			} else {
				const auto = embedCandidate(diff.regions, a, n) ?? responsiveRegionsCandidate(diff.regions, a, n, diff.differing, { old: PNG.sync.read(a.screenshot), new: PNG.sync.read(n.screenshot) });
				const failure: Failure = { route, dimension: 'visual', check: 'screenshot', viewport, expected: 'same pixels outside the noise mask', actual: where, hint: HINTS.visual, ...(auto ? { automatic: auto } : {}) };
				if (nearest[0]) failureElements.set(failure, { new: nearest[0] });
				failures.push(failure);
			}
			if (diff.png) visualDiffs.push({ viewport, png: diff.png });
		}

		failures.push(...embedFailures(route, viewport, a, bs, n));
		failures.push(...loopFailures(route, viewport, a, bs, n));
		failures.push(...cssFailures(route, viewport, a, still, n));
		if (a.a11y && n.a11y) failures.push(...compareA11y(route, viewport, a.a11y, bs.flatMap((b) => (b.a11y ? [b.a11y] : [])), n.a11y));

		a.images.forEach((img, i) => {
			const other = n.images[i];
			if (bs.some((b) => !b.images[i] || b.images[i]!.naturalWidth !== img.naturalWidth || b.images[i]!.broken !== img.broken)) return;
			const expected = img.broken ? 'broken' : `${img.naturalWidth}x${img.naturalHeight}`;
			const actual = !other ? '(absent)' : other.broken ? 'broken' : `${other.naturalWidth}x${other.naturalHeight}`;
			const auto = (other && other.src === img.src && /^https?:/.test(img.src) ? embedImageCandidate(img.src, a, n) : responsiveImageCandidate(img, other)) ?? unshownLazyCandidate(img, other);
			if (expected !== actual) failures.push({ route, dimension: 'assets', check: `image #${i + 1} ${img.src}`, viewport, expected, actual, hint: HINTS.image, ...(auto ? { automatic: auto } : {}) });
		});
		failures.push(...fontFailures(route, viewport, a, bs, n));
	}

	const images = imageLoading(route, oldA.pages, next.pages);
	failures.push(...images.failures);

	const desktop = Object.keys(oldA.pages)[0]!;
	// A page's addresses on its own origin are compared by path: each site names its own origin (the original whatever its build
	// names, the port its public URL), and the port's origin is selfUrlFailures' to judge. An alternate on another origin keeps its whole address.
	const withoutLocale = (seo: Readonly<Record<string, string>>) => {
		const own = ownOrigins(seo);
		return Object.fromEntries(Object.entries(seo).filter(([key]) => !LOCALE_KEYS.has(key)).map(([key, value]) => [key, isSelfUrl(key) && own.has(originIn(value) ?? '') ? selfPath(value) : value]));
	};
	const seo = diffFields(fieldTemplates(withoutLocale(oldA.pages[desktop]!.seo), ...others.map((o) => withoutLocale(o.pages[desktop]!.seo))), withoutLocale(next.pages[desktop]?.seo ?? {}), drawn?.pages[desktop] && withoutLocale(drawn.pages[desktop]!.seo));
	if (next.pages[desktop]) failures.push(...compareI18n(route, desktop, oldA.pages[desktop]!, others.map((o) => o.pages[desktop]!), next.pages[desktop]!));
	// Reported as each side wrote it: the path is what was compared, the address is what a visitor's tools read.
	const shown = (seo: Readonly<Record<string, string>> | undefined, key: string, compared: string | undefined) => (compared !== undefined && isSelfUrl(key) && seo?.[key] !== undefined ? seo[key] : compared);
	for (const d of seo) failures.push({ route, dimension: 'seo', check: d.key, expected: fmt(shown(oldA.pages[desktop]!.seo, d.key, d.expected)), actual: fmt(shown(next.pages[desktop]?.seo, d.key, d.actual)), hint: seoHint(d.key) });

	const stableIn = others.map((o) => new Set(uniqueAssets(o).map((a) => a.url)));
	const newAssets = new Map(uniqueAssets(next).map((a) => [a.url, a]));
	const reported = new Set<string>();
	for (const asset of uniqueAssets(oldA)) {
		if (!asset.url.startsWith('/') || asset.fingerprinted || stableIn.some((set) => !set.has(asset.url)) || asset.status >= 400) continue;
		const found = newAssets.get(asset.url) ?? probes.get(asset.url);
		if (!found || found.status >= 400) {
			reported.add(asset.url);
			const auto = runtimeCandidate(asset, newAssets.has(asset.url));
			failures.push({ route, dimension: 'assets', check: `${asset.type} ${asset.url}`, expected: `${asset.status} ${asset.contentType}`, actual: found ? `${found.status} ${found.contentType}` : 'not served', hint: HINTS.assetMissing, ...(auto ? { automatic: auto } : {}) });
		} else if (!sameContentType(found.contentType, asset.contentType)) {
			failures.push({ route, dimension: 'assets', check: `${asset.type} ${asset.url}`, expected: asset.contentType, actual: found.contentType, hint: HINTS.assetType });
		}
	}
	// The same file failing for the old page too (a third party's rate limit answering both) is not the port's.
	const failedOnOld = new Set(olds.flatMap((o) => uniqueAssets(o).filter((a) => a.status >= 400).map((a) => a.url)));
	for (const asset of newAssets.values()) {
		if (asset.status >= 400 && !reported.has(asset.url) && !failedOnOld.has(asset.url)) {
			failures.push({ route, dimension: 'assets', check: `${asset.type} ${asset.url}`, expected: 'a successful response', actual: `${asset.status}`, hint: HINTS.assetBroken });
		}
	}
	for (const [url, size] of Object.entries(oldA.pages[desktop]!.decoded)) {
		const other = next.pages[desktop]?.decoded[url];
		if (other && (other.width !== size.width || other.height !== size.height)) {
			const auto = /^https?:/.test(url) ? embedImageCandidate(url, oldA.pages[desktop]!, next.pages[desktop]!) : undefined;
			failures.push({ route, dimension: 'assets', check: `decoded size of ${url}`, expected: `${size.width}x${size.height}`, actual: `${other.width}x${other.height}`, hint: HINTS.assetDimensions, ...(auto ? { automatic: auto } : {}) });
		}
	}

	const kept = next.pages[desktop]?.storage;
	const owner = storageOwner(olds.flatMap((o) => Object.values(o.pages)), Object.values(next.pages));
	const stored = kept && storageFailure(route, 'behaviour', 'browser storage after the page loads', olds.map((o) => o.pages[desktop]?.storage ?? []), kept, owner);
	if (stored) failures.push(stored);
	failures.push(...compareNetwork(route, olds.map((o) => o.pages[desktop]?.network), next.pages[desktop]?.network, oldA.origin, next.origin, clients));
	const oldNet = oldA.pages[desktop]?.network;
	const newNet = next.pages[desktop]?.network;
	const network = oldNet && newNet ? { old: contractLines(oldNet, oldA.origin), new: contractLines(newNet, next.origin), server: { old: oldNet.server, new: newNet.server } } : undefined;

	const wa = oldA.pages[desktop]!.weight;
	const wn = next.pages[desktop]?.weight ?? { downloaded: 0, source: 0, executed: 0, scripts: [] };
	failures.push(...weightFailures(route, olds, next));

	return withFailures({ route, ok: true, dimensions: {} as RouteResult['dimensions'], failures: [], weight: { old: { downloaded: wa.downloaded, source: wa.source, executed: wa.executed }, new: { downloaded: wn.downloaded, source: wn.source, executed: wn.executed } }, visualDiffs, shots, ...(network ? { network } : {}), ...(images.improvements.length ? { improvements: images.improvements } : {}) }, failures);
}

export function withFailures(result: RouteResult, failures: readonly Failure[], extra: Partial<Pick<RouteResult, 'shots' | 'states' | 'journeys' | 'coverage' | 'noise' | 'writes' | 'responsiveness' | 'motion' | 'filmstrips' | 'navigation' | 'load' | 'feel'>> = {}): RouteResult {
	const failed = new Set(failures.map((f) => f.dimension));
	const timed = Boolean(extra.responsiveness ?? result.responsiveness);
	const moved = Boolean(extra.motion ?? result.motion);
	const navigated = Boolean(extra.navigation ?? result.navigation);
	const loaded = Boolean(extra.load ?? result.load);
	const felt = Boolean(extra.feel ?? result.feel);
	// Screenshots left to the template's representative stay skipped: adding failures does not make them checked here.
	const leftToRepresentative = (d: Dimension) => d === 'visual' && result.dimensions?.visual === 'skipped';
	const dimensions = Object.fromEntries(DIMENSIONS.map((d) => [d, failed.has(d) ? 'fail' : (d === 'responsiveness' && !timed) || (d === 'motion' && !moved) || (d === 'navigation' && !navigated) || (d === 'load' && !loaded) || (d === 'feel' && !felt) || leftToRepresentative(d) ? 'skipped' : 'pass'])) as Record<Dimension, 'pass' | 'fail' | 'skipped'>;
	// A route that was never compared stays not green, whatever failures are added to it.
	return { ...result, ...extra, ok: failures.length === 0 && !result.blocked && !result.infrastructure, dimensions, failures };
}
