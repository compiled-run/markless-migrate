import { parse } from 'yuku-css';

// biome-ignore lint/suspicious/noExplicitAny: yuku-css's syntax tree, walked generically
type Node = any;

/** One style rule as a build writes it out: its selectors' shape with each class left out, and those classes in order. */
interface Flat {
	readonly shape: string;
	readonly classes: readonly string[];
}

// A selector's part: a class (`cls`), the nesting `&` (`nest`), or any other node as it is.
type Token = Node;

// At-rules whose blocks hold no style rules a class names (keyframe stops, font faces): left out on both sides.
const NO_RULES = new Set(['keyframes', '-webkit-keyframes', 'font-face', 'property', 'counter-style', 'page']);

/** A node's shape, every class in it collected and left out (inside :not() and :is() too). */
function shapeOf(node: Node, classes: string[]): string {
	if (node === null || typeof node !== 'object') return JSON.stringify(node ?? null);
	if (Array.isArray(node)) return `[${node.map((n) => shapeOf(n, classes)).join(',')}]`;
	if (node.type === 'ClassSelector') {
		classes.push(node.name);
		return '.';
	}
	// An attribute's value is the same quoted or not.
	if (node.type === 'AttributeSelector') return `[${node.name?.name}${node.matcher ?? ''}${node.value ? JSON.stringify(node.value.value ?? node.value.name) : ''}${node.flags ?? ''}]`;
	return `{${Object.keys(node).filter((k) => k !== 'start' && k !== 'end' && k !== 'loc').sort().map((k) => `${k}:${shapeOf(node[k], classes)}`).join(',')}}`;
}

function tokens(selector: Node): Token[] {
	return (selector.children as Node[]).map((c) => (c.type === 'ClassSelector' ? { cls: c.name as string } : c.type === 'NestingSelector' ? { nest: true as const } : c));
}

/** A nested selector under each of its parent's, as CSS nesting resolves it. */
function nested(parents: readonly Token[][] | undefined, own: Token[]): Token[][] {
	if (!parents) return [own];
	const holds = own.some((t) => typeof t === 'object' && 'nest' in t);
	return parents.map((p) => (holds ? own.flatMap((t) => (typeof t === 'object' && 'nest' in t ? p : [t])) : [...p, { type: 'Combinator', name: ' ' }, ...own]));
}

function flatOf(selectors: readonly Token[][], context: string): Flat {
	const classes: string[] = [];
	const shape = selectors.map((s) => s.map((t) => (typeof t === 'object' && 'cls' in t ? (classes.push(t.cls), '.') : shapeOf(t, classes))).join('')).join(',');
	return { shape: `${context}${shape}`, classes };
}

/** The style rules a stylesheet's build writes, in order: nesting resolved, rules without declarations left out. */
function flatten(nodes: readonly Node[], parents: readonly Token[][] | undefined, context: string, out: Flat[]): void {
	for (const node of nodes) {
		if (node.type === 'Rule' && node.prelude?.type === 'SelectorList') {
			const selectors = (node.prelude.children as Node[]).flatMap((s) => nested(parents, tokens(s)));
			const children = (node.block?.children ?? []) as Node[];
			if (children.some((c) => c.type === 'Declaration')) out.push(flatOf(selectors, context));
			flatten(children.filter((c) => c.type !== 'Declaration'), selectors, context, out);
		} else if (node.type === 'Atrule' && node.block && !NO_RULES.has(String(node.name).toLowerCase())) {
			flatten(node.block.children ?? [], parents, `${context}@${node.name}${shapeOf(node.prelude, [])}`, out);
		}
	}
}

function rulesOf(css: string): Flat[] | undefined {
	try {
		const out: Flat[] = [];
		flatten(parse(css).ast.children ?? [], undefined, '', out);
		return out;
	} catch {
		return undefined;
	}
}

/**
 * A CSS module's class names as its build renamed them: the module's rules, in their order, are a run of a built
 * stylesheet's rules alike in every selector but for the classes, each local class always the same built one. Only a
 * class the module's rules name is found (a class of an empty rule is not); undefined where no built stylesheet, or
 * more than one place in them, holds the run.
 */
export function cssModuleClasses(module: string, built: readonly string[]): ReadonlyMap<string, string> | undefined {
	const own = rulesOf(module);
	if (!own?.length) return undefined;
	let found: Map<string, string> | undefined;
	let key: string | undefined;
	for (const sheet of built) {
		const rules = rulesOf(sheet) ?? [];
		for (let at = 0; at + own.length <= rules.length; at++) {
			const names = aligned(own, rules, at);
			if (!names) continue;
			const text = JSON.stringify([...names].sort());
			// The same module in two sheets (two pages' bundles) names its classes alike; anything else is ambiguous.
			if (key !== undefined && key !== text) return undefined;
			key = text;
			found = names;
		}
	}
	return found;
}

function aligned(own: readonly Flat[], rules: readonly Flat[], at: number): Map<string, string> | undefined {
	const names = new Map<string, string>();
	const back = new Map<string, string>();
	for (const [i, rule] of own.entries()) {
		const other = rules[at + i]!;
		if (other.shape !== rule.shape || other.classes.length !== rule.classes.length) return undefined;
		for (const [k, local] of rule.classes.entries()) {
			const name = other.classes[k]!;
			if ((names.get(local) ?? name) !== name || (back.get(name) ?? local) !== local) return undefined;
			names.set(local, name);
			back.set(name, local);
		}
	}
	return names;
}
