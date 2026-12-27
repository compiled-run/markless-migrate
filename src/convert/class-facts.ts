import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { builtStarts, classFacts, MODULE, parseModule, withBuilt, type ClassFacts } from './built-classes.ts';
import { moduleLoads, opener, pathsOf, readModule, type Load } from './code-reach.ts';
import { classTokens } from './used-css.ts';

// biome-ignore lint/suspicious/noExplicitAny: ESTree from yuku and yuku-tsrx, walked generically
type Node = any;

interface ModuleFacts {
	/** Every string the module's code holds, outside a host element's literal class attribute. */
	readonly strings: readonly string[];
	/** Each host element's literal class attribute. */
	readonly elements: readonly string[];
	/** The app modules it imports, statically or dynamically. */
	readonly imports: readonly Load[];
	/** What its templates say about the classes they build (built-classes.ts). */
	readonly classes?: ClassFacts;
}

function literal(node: Node): Node | undefined {
	if (!node) return undefined;
	if ((node.type === 'Literal' || node.type === 'StringLiteral') && typeof node.value === 'string') return node;
	if (node.type === 'JSXExpressionContainer') return literal(node.expression);
	return undefined;
}

function factsOf(file: string, text: string): ModuleFacts {
	const program: Node = parseModule(file, text);
	if (!program) return { strings: [text], elements: [], imports: [] };
	const markup = new Set<Node>();
	const strings: string[] = [];
	const visit = (node: Node): void => {
		if (!node || typeof node !== 'object') return;
		if (Array.isArray(node)) {
			for (const child of node) visit(child);
			return;
		}
		if (node.type === 'JSXElement') {
			const name = node.openingElement?.name;
			if (name?.type === 'JSXIdentifier' && /^[a-z]/.test(name.name))
				for (const a of node.openingElement.attributes ?? []) {
					const key = a.type === 'JSXAttribute' && a.name?.type === 'JSXIdentifier' ? a.name.name : undefined;
					const value = (key === 'class' || key === 'className') && literal(a.value);
					if (value) markup.add(value);
				}
		} else if ((node.type === 'Literal' || node.type === 'StringLiteral') && typeof node.value === 'string' && !markup.has(node)) strings.push(node.value);
		else if (node.type === 'TemplateElement') strings.push(node.value?.cooked ?? node.value?.raw ?? '');
		for (const key of Object.keys(node)) if (key !== 'parent' && typeof node[key] === 'object') visit(node[key]);
	};
	visit(program);
	return { strings, ...(MODULE.test(file) ? { classes: classFacts(program) } : {}), elements: [...markup].map((n) => n.value as string), imports: moduleLoads(program, file).loads.filter((l) => !/\.(?:css|svg|png|json|woff2?)(?:\?|$)/.test(l.file)) };
}

/**
 * What a page's code says about classes, over every app module the entries load: `elements`, each host element's literal
 * class attribute (only that element carries it), and `floating`, the tokens of every other string, which code can put on
 * any element, with every class a template literal builds (`style-${name}`: each class starting `style-`). A class built
 * by joining strings otherwise is not seen, as usedCss does not see it either. With the `routes` that show the page, a
 * module loaded only at other paths does not count (code-reach.ts). `everywhere`: the lib/ files that count for every page,
 * as usedStylesheets found them; all of lib/ without it.
 */
export function codeClasses(app: string, everywhere?: readonly string[]): (entries: readonly string[], routes?: readonly string[]) => Promise<{ elements: string[][]; floating: { has(token: string): boolean } }> {
	// Modules other modules import are read once; an entry (a page, often megabytes) is read for its own call and let go.
	const modules = new Map<string, Promise<ModuleFacts | undefined>>();
	const opens = opener();
	const load = (file: string) => readModule(file).then((found) => found && factsOf(found.file, found.text));
	const facts = (file: string, entry: boolean) => {
		if (entry && !modules.has(file)) return load(file);
		if (!modules.has(file)) modules.set(file, load(file));
		return modules.get(file)!;
	};
	let lib: Promise<string[]> | undefined;
	const libModules = () => (lib ??= everywhere ? Promise.resolve(everywhere.filter((f) => MODULE.test(f))) : readdir(join(app, 'lib'), { recursive: true, withFileTypes: true }).then((es) => es.filter((e) => e.isFile() && MODULE.test(e.name)).map((e) => join(e.parentPath, e.name)), () => []));
	return async (entries, routes) => {
		const paths = routes && pathsOf(routes);
		const seen = new Set<string>();
		const roots = new Set(entries.map((e) => resolve(app, e)));
		const queue = [...roots];
		const strings: string[] = [];
		const classes: ClassFacts[] = [];
		const elements: string[][] = [];
		while (queue.length) {
			const file = queue.pop()!;
			if (seen.has(file) || !file.startsWith(`${app}/`)) continue;
			seen.add(file);
			const f = await facts(file, roots.has(file));
			if (!f) continue;
			strings.push(...f.strings);
			if (f.classes) classes.push(f.classes);
			for (const c of f.elements) elements.push(c.split(/\s+/).filter(Boolean));
			for (const l of f.imports) if (await opens(l, paths)) queue.push(l.file);
		}
		for (const file of await libModules()) if (!seen.has(file)) {
			const f = await facts(file, false);
			if (f?.classes) classes.push(f.classes);
		}
		return { elements, floating: withBuilt(classTokens(strings), builtStarts(classes)) };
	};
}

/** Whether some element of a page can carry every class of both lists. */
export type Together = (a: readonly string[], b: readonly string[]) => boolean;

/** From the page's elements (each one's class list) and the tokens its code can add to any element: an element that already has the rest. */
export function together(elements: Iterable<readonly string[]>, floating: { has(token: string): boolean }): Together {
	const byClass = new Map<string, Set<number>>();
	let i = 0;
	for (const classes of elements) {
		for (const c of classes) byClass.set(c, (byClass.get(c) ?? new Set()).add(i));
		i++;
	}
	return (a, b) => {
		const need = [...new Set([...a, ...b])].filter((c) => !floating.has(c));
		if (!need.length) return true;
		const sets = need.map((c) => byClass.get(c));
		if (sets.some((s) => !s)) return false;
		const [rarest, ...rest] = (sets as Set<number>[]).sort((x, y) => x.size - y.size);
		for (const el of rarest!) if (rest.every((s) => s.has(el))) return true;
		return false;
	};
}
