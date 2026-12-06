// Convert's parts manifest: for each page module of a converted app, each component instance it renders, with the input the
// instance renders from and where its root element sits. check reads it to tell whether two routes show a control rendered by
// the same component with the same input (src/check/parts.ts). It is read from the app's own source with the tsrx parser, so
// the manifest says what the files convert wrote say, for a fresh convert and for an app converted before it existed.
//
// An element's path counts element children from the page's first node. Anything whose place or input the source does not
// fix (an @if on state, a loop, an expression that may render elements, a spread, a component whose roots are not known) leaves
// the instances after it, or that depend on it, out of the manifest: check then carries nothing there.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, posix, relative, sep } from 'node:path';
import { parse as parseTsrx } from 'yuku-tsrx';
import { PARTS_MANIFEST_FILE, PARTS_MANIFEST_VERSION, type PartInstance, type PartsManifest } from '../check/parts.ts';

/** The few fields of the tsrx parser's nodes this reads. */
interface Node {
	readonly type: string;
	readonly start: number;
	readonly end: number;
	readonly [key: string]: unknown;
}

const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && typeof (v as Node).type === 'string';
const nodes = (v: unknown): Node[] => (Array.isArray(v) ? v.filter(isNode) : []);

/** Attributes whose value names an element by id: a page's derived ids are compared by how they point at each other, not their text. */
const REFS = new Set(['id', 'for', 'htmlFor', 'aria-controls', 'aria-labelledby', 'aria-describedby', 'aria-owns', 'aria-activedescendant', 'aria-details', 'aria-errormessage', 'headers', 'list', 'form']);

/** A literal value the source fixes: a string, number, boolean or null, or an object or array of them. */
type Value = string | number | boolean | null | readonly Value[] | { readonly [key: string]: Value };
const UNKNOWN = Symbol('unknown');

function literal(node: Node | undefined, scope: ReadonlyMap<string, Value>): Value | typeof UNKNOWN {
	if (!node) return UNKNOWN;
	switch (node.type) {
		case 'Literal':
		case 'StringLiteral':
		case 'NumericLiteral':
		case 'BooleanLiteral':
			return (node.value as Value) ?? null;
		case 'NullLiteral':
			return null;
		case 'TemplateLiteral':
			return nodes(node.expressions).length ? UNKNOWN : nodes(node.quasis).map((q) => ((q.value as { cooked?: string }).cooked ?? '')).join('');
		case 'Identifier':
			return scope.has(node.name as string) ? scope.get(node.name as string)! : UNKNOWN;
		case 'ObjectExpression': {
			const out: Record<string, Value> = {};
			for (const p of nodes(node.properties)) {
				if (p.type !== 'Property' || p.computed) return UNKNOWN;
				const key = p.key as Node;
				const name = key.type === 'Identifier' ? (key.name as string) : literal(key, scope);
				if (typeof name !== 'string' && typeof name !== 'number') return UNKNOWN;
				const v = literal(p.value as Node, scope);
				if (v === UNKNOWN) return UNKNOWN;
				out[String(name)] = v;
			}
			return out;
		}
		case 'ArrayExpression': {
			const out: Value[] = [];
			for (const e of nodes(node.elements)) {
				const v = literal(e, scope);
				if (v === UNKNOWN) return UNKNOWN;
				out.push(v);
			}
			return out;
		}
		case 'TSAsExpression':
		case 'TSSatisfiesExpression':
		case 'ParenthesizedExpression':
			return literal(node.expression as Node, scope);
		default:
			return UNKNOWN;
	}
}

/** The consts a module or a component body declares with a value the source fixes. */
function constants(statements: readonly Node[], into: Map<string, Value>): void {
	for (const s of statements) {
		const decl = s.type === 'ExportNamedDeclaration' && isNode(s.declaration) ? s.declaration : s;
		if (decl.type !== 'VariableDeclaration' || decl.kind !== 'const') continue;
		for (const d of nodes(decl.declarations)) {
			const id = d.id as Node;
			if (id.type !== 'Identifier') continue;
			const v = literal(d.init as Node | undefined, into);
			if (v !== UNKNOWN) into.set(id.name as string, v);
		}
	}
}

/** A parsed module: its default component's parameters, body statements and template, its consts and its relative imports. */
interface Module {
	readonly file: string;
	readonly text: string;
	readonly consts: Map<string, Value>;
	readonly imports: Map<string, string>;
	readonly params: readonly Node[];
	readonly body: readonly Node[];
	readonly render: Node | undefined;
}

async function parseModule(app: string, file: string): Promise<Module | undefined> {
	const text = await readFile(join(app, file), 'utf8').catch(() => undefined);
	if (text === undefined) return undefined;
	let program: Node;
	try {
		program = parseTsrx(text, { lang: 'tsx' }).program as unknown as Node;
	} catch {
		return undefined;
	}
	const statements = nodes(program.body);
	const consts = new Map<string, Value>();
	constants(statements, consts);
	const imports = new Map<string, string>();
	for (const s of statements) {
		if (s.type !== 'ImportDeclaration') continue;
		const source = (s.source as Node).value as string;
		if (!source.startsWith('.')) continue;
		for (const spec of nodes(s.specifiers)) if (spec.type === 'ImportDefaultSpecifier') imports.set((spec.local as Node).name as string, posix.normalize(posix.join(posix.dirname(file), source)));
	}
	const exported = statements.find((s) => s.type === 'ExportDefaultDeclaration');
	const fn = exported && isNode(exported.declaration) && exported.declaration.type === 'FunctionDeclaration' ? exported.declaration : undefined;
	const block = fn && isNode(fn.body) && fn.body.type === 'JSXCodeBlock' ? fn.body : undefined;
	return { file, text, consts, imports, params: fn ? nodes(fn.params) : [], body: block ? nodes(block.body) : [], render: block && isNode(block.render) ? block.render : undefined };
}

/** The children a template node lays out in its parent, @if arms the source decides and fragments flattened; undefined where the source does not decide them. */
function laidOut(children: readonly Node[], scope: ReadonlyMap<string, Value>): (Node | typeof UNKNOWN)[] {
	const out: (Node | typeof UNKNOWN)[] = [];
	for (const c of children) {
		if (c.type === 'JSXText') continue;
		if (c.type === 'JSXExpressionContainer') {
			const e = c.expression as Node;
			if (e.type === 'JSXEmptyExpression' || literal(e, scope) !== UNKNOWN) continue;
			out.push(UNKNOWN);
		} else if (c.type === 'JSXFragment') out.push(...laidOut(nodes(c.children), scope));
		else if (c.type === 'JSXIfExpression') {
			const test = literal(c.test as Node, scope);
			if (typeof test !== 'boolean') {
				out.push(UNKNOWN);
				continue;
			}
			const arm = (test ? c.consequent : c.alternate) as Node | null;
			if (!arm) continue;
			out.push(...laidOut(arm.type === 'BlockStatement' ? nodes(arm.body) : [arm], scope));
		} else if (c.type === 'JSXElement') out.push(c);
		else out.push(UNKNOWN);
	}
	return out;
}

const tagOf = (el: Node) => {
	const name = (el.openingElement as Node).name as Node;
	return name.type === 'JSXIdentifier' ? (name.name as string) : undefined;
};
const isComponent = (tag: string) => tag[0] !== tag[0]!.toLowerCase();

class Reader {
	readonly #app: string;
	readonly #modules = new Map<string, Promise<Module | undefined>>();
	readonly #roots = new Map<string, Promise<readonly string[] | undefined>>();
	constructor(app: string) {
		this.#app = app;
	}
	module(file: string): Promise<Module | undefined> {
		const known = this.#modules.get(file);
		if (known) return known;
		const parsing = parseModule(this.#app, file.endsWith('.tsrx') ? file : `${file}.tsrx`);
		this.#modules.set(file, parsing);
		return parsing;
	}

	/** The tags of the root elements a component renders, or undefined when its source does not fix them. */
	roots(file: string, seen: ReadonlySet<string> = new Set()): Promise<readonly string[] | undefined> {
		const known = this.#roots.get(file);
		if (known) return known;
		const reading = (async () => {
			if (seen.has(file)) return undefined;
			const m = await this.module(file);
			if (!m?.render) return undefined;
			const scope = new Map(m.consts);
			constants(m.body, scope);
			const tags: string[] = [];
			for (const n of laidOut([m.render], scope)) {
				if (n === UNKNOWN) return undefined;
				const tag = tagOf(n);
				if (!tag) return undefined;
				if (!isComponent(tag)) tags.push(tag);
				else {
					const child = m.imports.get(tag);
					const inner = child ? await this.roots(child, new Set([...seen, file])) : undefined;
					if (!inner) return undefined;
					tags.push(...inner);
				}
			}
			return tags;
		})();
		this.#roots.set(file, reading);
		return reading;
	}

	/**
	 * What an instance renders from: its props by value and its slot content by source. A prop the component reads only as the key
	 * into a table the module fixes (`VALUES[path]`) counts as that table's row, with the values its markup puts in id references
	 * numbered by first use. Undefined when a prop's value or use is not fixed by the source.
	 */
	async input(component: string, el: Node, scope: ReadonlyMap<string, Value>, text: string): Promise<string | undefined> {
		const props: Record<string, Value> = {};
		for (const a of nodes((el.openingElement as Node).attributes)) {
			if (a.type !== 'JSXAttribute') return undefined;
			const name = (a.name as Node).name as string;
			const v = a.value ? (a.value as Node).type === 'JSXExpressionContainer' ? literal((a.value as Node).expression as Node, scope) : literal(a.value as Node, scope) : true;
			if (v === UNKNOWN) return undefined;
			props[name] = v;
		}
		const children = nodes(el.children).filter((c) => !(c.type === 'JSXText' && !(c.value as string).trim()));
		const slot = children.length ? createHash('sha256').update(text.slice(children[0]!.start, children.at(-1)!.end)).digest('base64url') : null;
		const m = await this.module(component);
		if (!m) return undefined;
		const read = tableReads(m);
		const used: Record<string, Value> = {};
		for (const [name, value] of Object.entries(props)) {
			const use = read.get(name);
			if (use === 'none') continue;
			if (use === undefined) {
				used[name] = value;
				continue;
			}
			const table = m.consts.get(use.table);
			if (!table || typeof table !== 'object' || Array.isArray(table) || typeof value !== 'string') return undefined;
			const row = (table as Record<string, Value>)[value] ?? {};
			if (typeof row !== 'object' || row === null || Array.isArray(row)) return undefined;
			const numbered = new Map<string, string>();
			const out: Record<string, Value> = {};
			for (const key of Object.keys(row).sort()) {
				const cell = (row as Record<string, Value>)[key]!;
				out[key] = use.refs.has(key) && typeof cell === 'string' ? cell.split(' ').filter(Boolean).map((id) => numbered.get(id) ?? (numbered.set(id, `#${numbered.size}`), numbered.get(id)!)).join(' ') : cell;
			}
			used[`${name}→${use.table}`] = out;
		}
		return JSON.stringify({ props: used, slot });
	}
}

/**
 * How a component reads each prop it destructures: not at all (`void path`), only as the key into one module-level table whose
 * row its markup reads cell by cell (with the cells that fill id references), or otherwise (absent from the map: read as is).
 */
function tableReads(m: Module): Map<string, 'none' | { readonly table: string; readonly refs: ReadonlySet<string> }> {
	const out = new Map<string, 'none' | { table: string; refs: Set<string> }>();
	const pattern = m.params[0];
	if (!pattern || pattern.type !== 'ObjectPattern') return out;
	const names = nodes(pattern.properties).flatMap((p) => (p.type === 'Property' && (p.value as Node).type === 'Identifier' ? [(p.value as Node).name as string] : []));
	for (const name of names) {
		// Every place the component's body and template read the prop, and how.
		const uses: Node[] = [];
		const parents = new Map<Node, Node>();
		const visit = (n: Node, parent?: Node) => {
			if (parent) parents.set(n, parent);
			if (n.type === 'Identifier' && n.name === name && parent && !(parent.type === 'Property' && parent.key === n && !parent.computed) && !(parent.type === 'MemberExpression' && parent.property === n && !parent.computed)) uses.push(n);
			for (const [key, v] of Object.entries(n)) {
				if (key === 'start' || key === 'end' || key === 'type') continue;
				if (isNode(v)) visit(v, n);
				else if (Array.isArray(v)) for (const x of v) if (isNode(x)) visit(x, n);
			}
		};
		for (const s of m.body) visit(s);
		if (m.render) visit(m.render);
		if (uses.every((u) => parents.get(u)?.type === 'UnaryExpression' && parents.get(u)!.operator === 'void')) {
			out.set(name, 'none');
			continue;
		}
		// `const values = TABLE[path] ?? {}`, and the template reading `values["v0"]` in attributes.
		const keyed = uses.map((u) => {
			const member = parents.get(u);
			if (member?.type !== 'MemberExpression' || !member.computed || member.property !== u || (member.object as Node).type !== 'Identifier') return undefined;
			let at: Node | undefined = parents.get(member);
			if (at?.type === 'LogicalExpression') at = parents.get(at);
			return at?.type === 'VariableDeclarator' && (at.id as Node).type === 'Identifier' ? { table: (member.object as Node).name as string, local: (at.id as Node).name as string } : undefined;
		});
		const first = keyed[0];
		if (!first || keyed.some((k) => !k || k.table !== first.table || k.local !== first.local)) continue;
		const refs = new Set<string>();
		const read = (n: Node, parent?: Node) => {
			if (n.type === 'MemberExpression' && (n.object as Node).type === 'Identifier' && (n.object as Node).name === first.local && n.computed) {
				const key = literal(n.property as Node, new Map());
				const attr = parent?.type === 'JSXExpressionContainer' ? parents.get(parent) : undefined;
				if (typeof key === 'string' && attr?.type === 'JSXAttribute' && REFS.has((attr.name as Node).name as string)) refs.add(key);
			}
			for (const [k, v] of Object.entries(n)) {
				if (k === 'start' || k === 'end' || k === 'type') continue;
				if (isNode(v)) read(v, n);
				else if (Array.isArray(v)) for (const x of v) if (isNode(x)) read(x, n);
			}
		};
		if (m.render) read(m.render);
		out.set(name, { table: first.table, refs });
	}
	return out;
}

/** Each component instance a page module renders whose root element the source places, with its input. */
async function pageInstances(reader: Reader, file: string): Promise<PartInstance[] | undefined> {
	const m = await reader.module(file);
	if (!m?.render) return undefined;
	const scope = new Map(m.consts);
	constants(m.body, scope);
	const out: PartInstance[] = [];
	const place = async (children: readonly Node[], at: readonly number[]) => {
		let index = 0;
		for (const n of laidOut(children, scope)) {
			if (n === UNKNOWN) return;
			const tag = tagOf(n);
			if (!tag) return;
			if (!isComponent(tag)) {
				await place(nodes(n.children), [...at, index]);
				index++;
				continue;
			}
			const component = m.imports.get(tag);
			const roots = component ? await reader.roots(component) : undefined;
			if (!component || !roots) return;
			if (roots.length === 1) {
				const input = await reader.input(component, n, scope, m.text);
				if (input !== undefined) out.push({ component: `${component}${component.endsWith('.tsrx') ? '' : '.tsrx'}`, input, path: [...at, index], tag: roots[0]! });
			}
			index += roots.length;
		}
	};
	await place([m.render], []);
	return out;
}

async function pageFiles(app: string, dir = 'pages'): Promise<string[]> {
	const entries = await readdir(join(app, dir), { withFileTypes: true }).catch(() => []);
	const out: string[] = [];
	for (const e of entries) {
		const path = posix.join(dir, e.name);
		if (e.isDirectory()) out.push(...(await pageFiles(app, path)));
		else if (e.name.endsWith('.tsrx')) out.push(path);
	}
	return out.sort();
}

/** The parts manifest of a converted app: each page module's component instances whose place and input its source fixes. */
export async function partsManifest(app: string): Promise<PartsManifest> {
	const reader = new Reader(app);
	const pages: Record<string, readonly PartInstance[]> = {};
	for (const file of await pageFiles(app)) {
		const instances = await pageInstances(reader, file);
		if (instances?.length) pages[file] = instances;
	}
	return { version: PARTS_MANIFEST_VERSION, pages };
}

/** Writes the manifest to the app's .migrate folder, where the build's output picks it up beside caching.json. */
export async function writePartsManifest(app: string, to = join(app, '.migrate', PARTS_MANIFEST_FILE)): Promise<{ readonly file: string; readonly pages: number; readonly instances: number }> {
	const manifest = await partsManifest(app);
	await mkdir(dirname(to), { recursive: true });
	await writeFile(to, `${JSON.stringify(manifest)}\n`);
	return { file: relative(app, to).split(sep).join('/'), pages: Object.keys(manifest.pages).length, instances: Object.values(manifest.pages).reduce((n, list) => n + list.length, 0) };
}
