// A class the old page's script gives an element both widths show, at one width only, applies at that width from the first paint.
import { parse } from 'yuku-css';
import { attr, setAttr, type Element } from './dom.ts';
import { unescape } from './used-css.ts';

export const PHONE_CLASS = 'data-mm-phone-class';
export const DESKTOP_CLASS = 'data-mm-desktop-class';

/** The classes each side alone gives the elements both show, on routes that switch at `desktopFrom`. */
export interface WidthClasses {
	readonly desktopFrom: number;
	readonly phone: Set<string>;
	readonly desktop: Set<string>;
}

// biome-ignore lint/suspicious/noExplicitAny: css-tree's AST, walked generically
type Node = any;

const classesOf = (el: Element) => new Set((attr(el, 'class') ?? '').split(/\s+/).filter(Boolean));

/** Marks the desktop element with the classes it and its phone twin hold apart, and records them in `into`. */
export function markWidthClasses(desktop: Element, phone: Element, into: WidthClasses): void {
	const d = classesOf(desktop);
	const p = classesOf(phone);
	const phoneOnly = [...p].filter((c) => !d.has(c));
	const desktopOnly = [...d].filter((c) => !p.has(c));
	if (phoneOnly.length) setAttr(desktop, PHONE_CLASS, phoneOnly.join(' '));
	if (desktopOnly.length) setAttr(desktop, DESKTOP_CLASS, desktopOnly.join(' '));
	for (const c of phoneOnly) into.phone.add(c);
	for (const c of desktopOnly) into.desktop.add(c);
}

const GROUPING = new Set(['media', 'supports', 'container', 'layer', 'scope', 'document']);
const quoted = (value: string) => `"${[...value].map((ch) => (ch === '"' || ch === '\\' ? `\\${ch}` : ch)).join('')}"`;

function classSelectors(node: Node, out: Node[] = []): Node[] {
	if (node?.type === 'ClassSelector') out.push(node);
	for (const child of node?.children ?? []) classSelectors(child, out);
	return out;
}

/** Each rule naming such a class, in place and with its specificity, matches the marked element only at the width that gives the class. */
export function widthClassCss(css: string, sides: readonly WidthClasses[]): string {
	if (!sides.some((s) => s.phone.size || s.desktop.size)) return css;
	let ast: Node;
	try {
		ast = parse(css).ast;
	} catch {
		return css;
	}
	const edits: { start: number; end: number; text: string }[] = [];
	const prelude = (rule: Node, phoneSide: WidthClasses | undefined) => {
		let text = '';
		let at = rule.prelude.start;
		for (const sel of classSelectors(rule.prelude)) {
			const name = unescape(sel.name);
			const replaced = phoneSide?.phone.has(name) ? `[${PHONE_CLASS}~=${quoted(name)}]` : sides.some((s) => s.desktop.has(name)) ? `${css.slice(sel.start, sel.end)}:not(:where([${DESKTOP_CLASS}~=${quoted(name)}]))` : undefined;
			if (replaced === undefined) continue;
			text += css.slice(at, sel.start) + replaced;
			at = sel.end;
		}
		return text + css.slice(at, rule.prelude.end);
	};
	const visit = (nodes: readonly Node[]) => {
		for (const node of nodes) {
			if (node.type === 'Atrule' && node.block && GROUPING.has(String(node.name).toLowerCase())) visit(node.block.children);
			if (node.type !== 'Rule' || node.prelude?.type !== 'SelectorList') continue;
			const names = new Set(classSelectors(node.prelude).map((s) => unescape(s.name)));
			const desktopSides = sides.filter((s) => [...s.desktop].some((c) => names.has(c)));
			const phoneSides = sides.filter((s) => [...s.phone].some((c) => names.has(c)));
			if (!desktopSides.length && !phoneSides.length) continue;
			const block = css.slice(node.prelude.end, node.end);
			const after = [
				...new Set(desktopSides.map((s) => s.desktopFrom)),
			].map((from) => ` @media (min-width: ${from}px) { ${css.slice(node.start, node.end)} }`);
			for (const s of phoneSides) after.push(` @media (max-width: ${s.desktopFrom - 0.02}px) { ${prelude(node, s)}${block} }`);
			edits.push({ start: node.start, end: node.end, text: `${prelude(node, undefined)}${block}${after.join('')}` });
		}
	};
	visit(ast.children ?? []);
	if (!edits.length) return css;
	let out = '';
	let at = 0;
	for (const e of edits.sort((a, b) => a.start - b.start)) {
		out += css.slice(at, e.start) + e.text;
		at = e.end;
	}
	return out + css.slice(at);
}
