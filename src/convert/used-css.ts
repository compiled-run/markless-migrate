import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { parse } from 'yuku-css';
import { builtStarts, classFacts, MODULE, parseModule, withBuilt, type ClassFacts } from './built-classes.ts';
import { moduleLoads, opener, pathsOf, readModule, type Load } from './code-reach.ts';

// biome-ignore lint/suspicious/noExplicitAny: css-tree's AST, walked generically
type Node = any;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", '#x27': "'" };

const DELIMITER = /["'`<>={}(),;]/g;
const WINDOW = 24;
const LONGEST = 256;

/**
 * Every word the given markup and code could put in a class or id attribute. Each whitespace-separated piece counts, and
 * so does each part of it between quotes and the punctuation around words, since a class itself may hold them
 * (`[&_svg:not([class*='size-'])]:size-4`). A class built by joining strings is not seen.
 */
export function classTokens(texts: Iterable<string>): Set<string> {
	const tokens = new Set<string>();
	// A piece's tokens are the piece's alone: one met again (a palette every page writes, a route's case repeated) adds nothing new.
	const pieces = new Set<string>();
	for (const raw of texts) {
		const text = raw.replace(/&(amp|lt|gt|quot|apos|#39|#x27);/g, (_, e: string) => ENTITIES[e]!);
		for (const piece of text.split(/\s+/)) {
			if (!piece || pieces.has(piece)) continue;
			pieces.add(piece);
			tokens.add(piece);
			const cuts = [...piece.matchAll(DELIMITER)].map((m) => m.index!);
			if (!cuts.length) continue;
			// Markup with no space in it is one long piece: a slice spans at most WINDOW delimiters and LONGEST characters.
			const starts = [0, ...cuts.map((i) => i + 1)];
			const ends = [...cuts, piece.length];
			for (let a = 0; a < starts.length; a++) {
				for (let b = a; b < ends.length && b <= a + WINDOW && ends[b]! - starts[a]! <= LONGEST; b++) if (ends[b]! > starts[a]!) tokens.add(piece.slice(starts[a], ends[b]));
			}
		}
	}
	return tokens;
}

/** Texts whose class and id words keep rules beyond the page's markup, under the reason they are kept for. */
export type Reached = readonly [reason: string, texts: readonly string[]];

export const unescape = (name: string) => name.replace(/\\([0-9a-fA-F]{1,6})[ \t\n]?|\\(.)/g, (_, hex: string | undefined, ch: string | undefined) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : ch!));

const ANY_OF = new Set(['is', 'where', 'matches', '-webkit-any', '-moz-any', 'has']);
// Rules in these at-rules are style rules; any other at-rule (@keyframes, @font-face, @property) is kept whole.
const GROUPING = new Set(['media', 'supports', 'container', 'layer', 'scope', 'starting-style', 'document']);

function possible(selector: Node, tokens: { has(token: string): boolean }): boolean {
	for (const part of selector.children ?? []) {
		if ((part.type === 'ClassSelector' || part.type === 'IdSelector') && !tokens.has(unescape(part.name))) return false;
		if (part.type === 'PseudoClassSelector' && ANY_OF.has(part.name.toLowerCase())) {
			const list = part.children?.[0];
			if (list?.type === 'SelectorList' && !list.children.some((s: Node) => possible(s, tokens))) return false;
		}
	}
	return true;
}

/** A rule or other at-rule the cut keeps or drops whole, by its start offset; a grouping at-rule holding none of them goes too. */
export type Leaf = Node;

/**
 * The text of `css` keeping only the leaves `keep` names (a style rule at any depth, an at-rule that groups no rules), in
 * source order and byte for byte: a grouping at-rule goes with its last leaf, except `@layer`, whose order it declares.
 */
export function keptText(css: string, ast: Node, keep: (leaf: Leaf) => boolean): string {
	const cuts: [number, number][] = [];
	// Returns whether anything in `nodes` stays.
	const walk = (nodes: readonly Node[]): boolean => {
		let kept = false;
		for (const node of nodes) {
			if (node.type === 'Rule') {
				if (!keep(node)) cuts.push([node.start, node.end]);
				else {
					walk(node.block.children);
					kept = true;
				}
			} else if (node.type === 'Atrule' && node.block && GROUPING.has(node.name.toLowerCase())) {
				if (walk(node.block.children) || node.name.toLowerCase() === 'layer') kept = true;
				else cuts.push([node.start, node.end]);
			} else if (node.type === 'Atrule' && !keep(node)) cuts.push([node.start, node.end]);
			else kept = true;
		}
		return kept;
	};
	walk(ast.children);
	if (!cuts.length) return css;
	// An at-rule cut whole holds cuts of its own rules: only the outermost count.
	cuts.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
	let out = '';
	let at = 0;
	for (const [start, end] of cuts) {
		if (start < at) continue;
		out += css.slice(at, start);
		at = end;
	}
	return out + css.slice(at);
}

/** Whether the page whose markup and code hold `tokens` keeps `leaf` (usedCss). */
export function usedLeaf(css: string, leaf: Leaf, tokens: { has(token: string): boolean }, late?: { readonly sheet: string; readonly withheld: ReadonlySet<string> }): boolean {
	if (leaf.type === 'Rule') return leaf.prelude?.type !== 'SelectorList' || leaf.prelude.children.some((s: Node) => possible(s, tokens));
	if (late && leaf.block && leaf.name.toLowerCase() === 'font-face') return !withheldFace(css, leaf, late);
	return true;
}

/**
 * The stylesheet without the style rules no element of the page can match: a rule goes when each of its selectors needs a
 * class or id (outside `:not()`) that `tokens` does not hold, and a grouping at-rule goes with its last rule, except
 * `@layer`, whose order it declares. What stays is the source text, byte for byte and in its order, so the cascade among
 * the kept rules is the original's. With `late`, an @font-face any of whose files is `withheld` (paths, its url()s
 * resolved from the stylesheet's path `sheet`) goes too: the page adds that face from script (late-fonts.ts).
 */
export function usedCss(css: string, tokens: { has(token: string): boolean }, late?: { readonly sheet: string; readonly withheld: ReadonlySet<string> }): string {
	let ast: Node;
	try {
		ast = parse(css).ast;
	} catch {
		return css;
	}
	return keptText(css, ast, (leaf) => usedLeaf(css, leaf, tokens, late));
}

function withheldFace(css: string, node: Node, late: { readonly sheet: string; readonly withheld: ReadonlySet<string> }): boolean {
	const src = (node.block.children as Node[]).find((d) => d.type === 'Declaration' && d.property.toLowerCase() === 'src');
	if (!src) return false;
	const base = new URL(late.sheet, 'http://sheet.invalid');
	return [...css.slice(src.value.start, src.value.end).matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/g)].some((m) => {
		const at = new URL(m[2]!, base);
		return late.withheld.has(at.origin === base.origin ? at.pathname + at.search : at.href);
	});
}

/** A cut sheet: the stylesheet it was cut from and the start offsets of the leaves (keptText) it keeps. */
export interface Cut {
	readonly href: string;
	readonly kept: ReadonlySet<number>;
}

function parsed(css: string): { css: string; ast: Node | undefined } {
	try {
		return { css, ast: parse(css).ast };
	} catch {
		return { css, ast: undefined };
	}
}

interface Tag {
	readonly tag: string;
	readonly attrs: Readonly<Record<string, string>>;
}

async function filesUnder(dir: string): Promise<string[]> {
	const entries = await readdir(dir, { withFileTypes: true, recursive: true }).catch(() => []);
	return entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
}

/**
 * Each page's same-origin stylesheets, cut to the rules its markup can match (usedCss): the page module and what it
 * imports, the Document and what it imports, statically or at the page's own paths (code-reach.ts), with every class
 * their template literals build, the served layers they name, and the files under lib/ no page imports (`everywhere`:
 * something else loads them, so any page may show what they hold). The cut sheet is written beside the original, so its relative
 * url()s still resolve, and the page's link names it. `texts` is what else the page's markup holds (its <html> and <body>
 * attributes, its head); `reached`, what else the old page showed, as texts under a reason (another viewport's
 * document, what a control's use showed), whose rules stay too. Returns the pages' head tags with the new hrefs, and in
 * `reachedBytes` the kept bytes by the first reason, in `reached`'s order, that keeps them beyond the page's markup.
 */
export async function usedStylesheets<T extends Tag>(app: string, heads: ReadonlyMap<string, { readonly page: string; readonly head: readonly T[]; readonly texts: readonly string[]; readonly reached?: readonly Reached[]; readonly withheld?: readonly string[] }>): Promise<{ heads: Map<string, T[]>; sheets: number; written: string[]; bytes: [number, number]; reachedBytes: Record<string, number>; cuts: Map<string, Cut>; unseen: string[]; everywhere: string[] }> {
	const publicDir = join(app, 'public');
	const texts = new Map<string, Promise<string>>();
	const read = (file: string) => {
		if (!texts.has(file)) texts.set(file, readFile(file, 'utf8').catch(() => ''));
		return texts.get(file)!;
	};
	// Each module is parsed once, for the classes its templates build and for what it loads.
	const facts = new Map<string, Promise<{ readonly classes: ClassFacts; readonly loads: readonly Load[] } | undefined>>();
	const factsOf = (file: string) => {
		if (!facts.has(file)) facts.set(file, MODULE.test(file) ? read(file).then((text) => { const program = parseModule(file, text); return program && { classes: classFacts(program), loads: moduleLoads(program, file).loads }; }) : Promise.resolve(undefined));
		return facts.get(file)!;
	};
	const named = new Map<string, Promise<string | undefined>>();
	const fileOf = (path: string) => {
		if (!named.has(path)) named.set(path, readModule(path).then((m) => m?.file));
		return named.get(path)!;
	};
	const opens = opener();
	// The files `entries` load on a page open at `paths`; at any path without them.
	const closure = async (entries: readonly string[], paths?: readonly string[]) => {
		const into = new Set<string>();
		const queue = entries.map((entry) => resolve(app, entry));
		while (queue.length) {
			const file = queue.pop()!;
			if (into.has(file)) continue;
			into.add(file);
			for (const load of (await factsOf(file))?.loads ?? []) {
				const next = load.file.startsWith(`${app}/`) && (await opens(load, paths)) ? await fileOf(load.file) : undefined;
				if (next) queue.push(next);
			}
			for (const m of (await read(file)).matchAll(/["'](\/_converted\/layers\/[^"']+(?:\.html|\/))["']/g)) into.add(join(publicDir, m[1]!.endsWith('/') ? `${m[1]}index.html` : m[1]!));
		}
		return into;
	};
	const lib = await filesUnder(join(app, 'lib'));
	const imported = await closure([...new Set([...heads.values()].map((h) => h.page)), 'document.tsui']);
	const everywhere = lib.filter((file) => !imported.has(file));
	// What many pages load has its words read once; a page's own files, often megabytes, are read for that page and let go.
	const common = new Set([...lib, ...(await closure(['document.tsui']))]);
	const words = new Map<string, Promise<Set<string>>>();
	const wordsOf = (file: string) => {
		if (!words.has(file)) words.set(file, read(file).then((text) => classTokens([text])));
		return words.get(file)!;
	};
	const everywhereWords = classTokens(await Promise.all(everywhere.map(read)));
	const factsIn = async (files: Iterable<string>) => (await Promise.all([...files].map(factsOf))).flatMap((f) => (f ? [f.classes] : []));
	const filesOf = new Map<string, Promise<Set<string>>>();
	const routeFiles = (route: string) => {
		// The not-found page shows at any path.
		const { page } = heads.get(route)!;
		if (!filesOf.has(route)) filesOf.set(route, closure([page, 'document.tsui'], page === 'pages/404.tsui' ? undefined : pathsOf([route])));
		return filesOf.get(route)!;
	};
	// Pages that load the same common files ask about the same words again and again.
	const answers = new Map<string, Map<string, boolean>>();
	const commonWords = async (files: ReadonlySet<string>) => {
		const list = [...files].sort();
		const key = list.join('\n');
		const known = answers.get(key) ?? answers.set(key, new Map()).get(key)!;
		const sets = [everywhereWords, ...(await Promise.all(list.map(wordsOf)))];
		return {
			has: (token: string) => {
				let held = known.get(token);
				if (held === undefined) known.set(token, (held = sets.some((s) => s.has(token))));
				return held;
			},
		};
	};
	const sheets = new Map<string, { css: string; ast: Node | undefined }>();
	const written = new Map<string, string>();
	const cuts = new Map<string, Cut>();
	const bytes: [number, number] = [0, 0];
	const reachedBytes: Record<string, number> = {};
	const out = new Map<string, T[]>();
	const ownFiles = async (route: string) => [...(await routeFiles(route))].filter((f) => !common.has(f));
	const ownTexts = async (route: string) => [...heads.get(route)!.texts, ...(await Promise.all((await ownFiles(route)).map(read)))];
	// A page and the pages it frames are one group with one cut, which the frames then fetch once.
	const groupOf = new Map<string, string>();
	const find = (route: string): string => {
		const up = groupOf.get(route) ?? route;
		return up === route ? route : find(up);
	};
	const canonical = new Map([...heads.keys()].map((route) => [route.replace(/(.)\/$/, '$1'), route]));
	const grouped = new Set<string>();
	for (const route of heads.keys()) {
		for (const text of await ownTexts(route)) {
			for (const m of text.matchAll(/<iframe\b[^>]*?\ssrc="(\/(?!\/)[^"?#]*)/g)) {
				const framed = canonical.get(m[1]!.replace(/(.)\/$/, '$1'));
				if (!framed) continue;
				grouped.add(route).add(framed);
				if (find(framed) !== find(route)) groupOf.set(find(framed), find(route));
			}
		}
	}
	const members = new Map<string, string[]>();
	for (const route of grouped) members.set(find(route), [...(members.get(find(route)) ?? []), route]);
	const groupTokens = new Map<string, Promise<Set<string>>>();
	for (const [route, { head, withheld }] of heads) {
		const withheldPaths = new Set(withheld ?? []);
		const group = members.has(find(route)) ? find(route) : undefined;
		if (group && !groupTokens.has(group)) groupTokens.set(group, Promise.all(members.get(group)!.map(ownTexts)).then((texts) => classTokens(texts.flat())));
		const ownTokens = group ? await groupTokens.get(group)! : classTokens(await ownTexts(route));
		const files = new Set((await Promise.all((group ? members.get(group)! : [route]).map(async (r) => [...(await routeFiles(r))]))).flat());
		const starts = builtStarts(await factsIn([...everywhere, ...files]));
		const loaded = await commonWords(new Set([...files].filter((f) => common.has(f))));
		const reached = new Map<string, string[]>();
		for (const r of group ? members.get(group)! : [route]) for (const [reason, texts] of heads.get(r)!.reached ?? []) reached.set(reason, [...(reached.get(reason) ?? []), ...texts]);
		const reasons = [...reached].map(([reason, texts]) => [reason, classTokens(texts)] as const);
		const upTo = (n: number) => withBuilt({ has: (t: string) => loaded.has(t) || ownTokens.has(t) || reasons.slice(0, n).some(([, set]) => set.has(t)) }, starts);
		// The page's markup alone, then with each reason added in turn: the last is what the cut keeps.
		const levels = [upTo(0), ...reasons.map((_, i) => upTo(i + 1))];
		const tokens = levels.at(-1)!;
		const tags: T[] = [];
		for (const tag of head) {
			const href = tag.attrs.href;
			if (tag.tag !== 'link' || !/\bstylesheet\b/.test(tag.attrs.rel ?? '') || tag.attrs.integrity !== undefined || !href || !/^\/(?!\/)[^?#]*\.css$/.test(href)) {
				tags.push(tag);
				continue;
			}
			if (!sheets.has(href)) sheets.set(href, parsed(await readFile(join(publicDir, href), 'utf8').catch(() => '')));
			const { css, ast } = sheets.get(href)!;
			const late = withheldPaths.size ? { sheet: href, withheld: withheldPaths } : undefined;
			const kept = new Set<number>();
			const used =
				css && ast
					? keptText(css, ast, (leaf) => {
							const keep = usedLeaf(css, leaf, tokens, late);
							if (keep) kept.add(leaf.start);
							return keep;
						})
					: css;
			if (!used || used === css) {
				tags.push(tag);
				continue;
			}
			const lengths = levels.map((level) => (level === tokens || !ast ? used.length : keptText(css, ast, (leaf) => usedLeaf(css, leaf, level, late)).length));
			const path = href.replace(/\.css$/, `.used-${createHash('sha256').update(used).digest('hex').slice(0, 12)}.css`);
			if (!written.has(path)) {
				written.set(path, used);
				cuts.set(path, { href, kept });
				await writeFile(join(publicDir, path), used);
			}
			bytes[0] += css.length;
			bytes[1] += used.length;
			reasons.forEach(([reason], i) => (reachedBytes[reason] = (reachedBytes[reason] ?? 0) + lengths[i + 1]! - lengths[i]!));
			tags.push({ ...tag, attrs: { ...tag.attrs, href: path } });
		}
		out.set(route, tags);
	}
	// Where code builds a class with no fixed start: the cut cannot see those classes.
	const unseen: string[] = [];
	for (const [file, got] of facts) {
		const f = await got;
		if (!f?.classes.unseen.length) continue;
		const text = await read(file);
		for (const at of f.classes.unseen) unseen.push(`${relative(app, file)}:${text.slice(0, at).split('\n').length}`);
	}
	return { heads: out, sheets: written.size, written: [...written.keys()], bytes, reachedBytes, cuts, unseen: unseen.sort(), everywhere };
}
