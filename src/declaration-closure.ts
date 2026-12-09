// The code a function can run, declaration by declaration: from named top-level bindings, every binding they reference,
// followed through imports and re-exports (code-closure.ts's module edges), plus each loaded module's top-level code that
// runs at load. A key over that code is unchanged by an edit to code the entries never reach.
import { createHash, randomUUID } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHILD_KEYS } from 'yuku/ast';
import { moduleEdges, resolveSpecifier, ROOT, type Target } from './code-closure.ts';
import { keyName, patternNames, rootName, type N } from './source/js.ts';

/** A top-level statement as the closure reads it: where it is and the names it reads. Its syntax tree is not kept. */
interface Statement {
	readonly start: number;
	readonly end: number;
	readonly references: readonly string[];
}

export interface Parsed {
	readonly file: string;
	readonly text: string;
	readonly ok: boolean;
	/** Top-level runtime binding to the statement that declares it. */
	readonly decls: ReadonlyMap<string, Statement>;
	readonly imports: ReadonlyMap<string, { readonly target: Target; readonly imported: string }>;
	readonly exports: ReadonlyMap<string, string>;
	readonly reexports: ReadonlyMap<string, { readonly target: Target; readonly imported: string }>;
	readonly stars: readonly Target[];
	/** What loading the module loads: its runtime static imports, re-exports and side-effect imports. */
	readonly loads: readonly Target[];
	/** Top-level statements run at load for their effect (a constant's initializer counts once something reads the constant). */
	readonly effects: readonly Statement[];
	/** Loads made from inside code (import(), require, new URL(…, import.meta.url), paths beside the module), by offset. */
	readonly inner: readonly { readonly at: number; readonly target: Target; readonly read: boolean }[];
	/** Declarations kept as load-time effects only because their initializer runs code. */
	readonly declEffects: ReadonlySet<Statement>;
	readonly unresolved: readonly { readonly at: number | undefined; readonly why: string }[];
}

const TYPE_NODE = /^TS(?!Enum|Module|As|Satisfies|NonNull|Instantiation|TypeAssertion|ParameterProperty|ExportAssignment|ImportEquals|ExternalModuleReference)/;
const EFFECT = new Set(['CallExpression', 'NewExpression', 'TaggedTemplateExpression', 'AwaitExpression', 'AssignmentExpression', 'UpdateExpression', 'YieldExpression', 'ImportExpression', 'UnaryExpression']);
const DEFERRED = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration']);

export function visit(node: N, enter: (node: N, parent: N | undefined, key: string | undefined) => boolean | void, parent?: N, key?: string): void {
	if (enter(node, parent, key) === false) return;
	for (const k of CHILD_KEYS[node.type] ?? []) {
		const child = node[k];
		if (Array.isArray(child)) for (const c of child) c && typeof c.type === 'string' && visit(c, enter, node, k);
		else if (child && typeof child.type === 'string') visit(child, enter, node, k);
	}
}

/** Names a node reads, its type annotations aside. A name a local binding shadows is kept: one binding too many is safe. */
export function references(node: N): Set<string> {
	const names = new Set<string>();
	visit(node, (n, parent, key) => {
		if (TYPE_NODE.test(n.type)) return false;
		if (n.type !== 'Identifier') return;
		if (parent && !parent.computed && key === 'property' && parent.type === 'MemberExpression') return;
		if (parent && !parent.computed && key === 'key' && /^(Property|MethodDefinition|PropertyDefinition|AccessorProperty)$/.test(parent.type)) return;
		names.add(n.name);
	});
	return names;
}

/** Whether evaluating the node at load runs code: a call, construction or assignment outside any function it defines. */
function runsAtLoad(node: N): boolean {
	let runs = false;
	visit(node, (n, parent, key) => {
		if (runs || TYPE_NODE.test(n.type)) return false;
		if (DEFERRED.has(n.type)) return false;
		if (n.type === 'StaticBlock' || n.type === 'Decorator' || (n.type === 'PropertyDefinition' && n.static && n.value)) runs = true;
		else if ((n.type === 'PropertyDefinition' || n.type === 'MethodDefinition') && !n.static && key === 'body' && parent?.type === 'ClassBody') return n.computed ? undefined : false;
		else if (EFFECT.has(n.type) && !(n.type === 'UnaryExpression' && n.operator !== 'delete')) runs = true;
		return !runs;
	});
	return runs;
}

async function load(file: string): Promise<Parsed> {
	const text = await readFile(file, 'utf8');
	const found = await moduleEdges(file, text);
	const offset = (site: string) => Number(/:(\d+)$/.exec(site)?.[1]);
	const unresolved = found.unresolved.map((u) => {
		const at = /^\S+:(\d+) /.exec(u)?.[1];
		return { at: at === undefined ? undefined : Number(at), why: u };
	});
	const body = ((found.program?.body ?? []) as N[]).filter(Boolean);
	const decls = new Map<string, N>();
	const imports = new Map<string, { target: Target; imported: string }>();
	const exports = new Map<string, string>();
	const reexports = new Map<string, { target: Target; imported: string }>();
	const stars: Target[] = [];
	const loads: Target[] = [];
	const effects: N[] = [];
	const declEffects = new Set<N>();
	const initialized: N[] = [];
	const structural = new Set<number>();
	const declare = (decl: N, stmt: N): boolean => {
		if (decl.type === 'VariableDeclaration') {
			if (decl.declare) return true;
			for (const d of decl.declarations as N[]) for (const name of patternNames(d.id)) decls.set(name, stmt);
			if ((decl.declarations as N[]).some((d) => d.init && runsAtLoad(d.init))) initialized.push(stmt);
			return true;
		}
		if (decl.type === 'FunctionDeclaration' || decl.type === 'ClassDeclaration' || decl.type === 'TSEnumDeclaration' || decl.type === 'TSModuleDeclaration') {
			if (decl.declare) return true;
			const name = decl.id?.type === 'Identifier' ? decl.id.name : undefined;
			if (name) decls.set(name, stmt);
			if (decl.type === 'ClassDeclaration' && runsAtLoad(decl)) effects.push(stmt);
			return true;
		}
		return TYPE_NODE.test(decl.type) || decl.type === 'EmptyStatement';
	};
	for (const stmt of body) {
		if (stmt.type === 'ImportDeclaration') {
			structural.add(stmt.start);
			if (stmt.importKind === 'type') continue;
			const target = resolveSpecifier(file, stmt.source.value);
			loads.push(target);
			for (const s of (stmt.specifiers ?? []) as N[]) {
				if (s.importKind === 'type') continue;
				const imported = s.type === 'ImportDefaultSpecifier' ? 'default' : s.type === 'ImportNamespaceSpecifier' ? '*' : (keyName(s.imported) ?? '');
				imports.set(s.local.name, { target, imported });
			}
		} else if (stmt.type === 'ExportAllDeclaration') {
			structural.add(stmt.start);
			if (stmt.exportKind === 'type') continue;
			const target = resolveSpecifier(file, stmt.source.value);
			loads.push(target);
			if (stmt.exported) reexports.set(keyName(stmt.exported) ?? '', { target, imported: '*' });
			else stars.push(target);
		} else if (stmt.type === 'ExportNamedDeclaration') {
			if (stmt.source) {
				structural.add(stmt.start);
				if (stmt.exportKind === 'type') continue;
				const target = resolveSpecifier(file, stmt.source.value);
				loads.push(target);
				for (const s of (stmt.specifiers ?? []) as N[]) if (s.exportKind !== 'type') reexports.set(keyName(s.exported) ?? '', { target, imported: keyName(s.local) ?? '' });
				continue;
			}
			if (stmt.declaration) {
				declare(stmt.declaration, stmt);
				const d = stmt.declaration as N;
				const names = d.type === 'VariableDeclaration' ? (d.declarations as N[]).flatMap((x) => patternNames(x.id)) : d.id?.type === 'Identifier' ? [d.id.name as string] : [];
				if (!TYPE_NODE.test(d.type) && !d.declare) for (const name of names) exports.set(name, name);
			}
			if (stmt.exportKind !== 'type') for (const s of (stmt.specifiers ?? []) as N[]) if (s.exportKind !== 'type') exports.set(keyName(s.exported) ?? '', keyName(s.local) ?? '');
		} else if (stmt.type === 'ExportDefaultDeclaration') {
			const d = stmt.declaration as N;
			if (d.type === 'Identifier') exports.set('default', d.name);
			else {
				const name = (d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id ? d.id.name : '*default*';
				decls.set(name, stmt);
				exports.set('default', name);
				if (d.type === 'ClassDeclaration' ? runsAtLoad(d) : d.type !== 'FunctionDeclaration') effects.push(stmt);
			}
		} else if (!declare(stmt, stmt)) effects.push(stmt);
	}
	// An initializer that calls this repository's code at load runs it whether or not anything reads what it declares.
	for (const stmt of initialized) {
		const project = (name: string | undefined) => !!name && (decls.has(name) || imports.get(name)?.target.kind === 'file');
		let calls = false;
		visit(stmt, (n) => {
			if (calls || DEFERRED.has(n.type)) return false;
			if ((n.type === 'CallExpression' || n.type === 'NewExpression') && project(rootName(n.callee))) calls = true;
		});
		if (calls) {
			effects.push(stmt);
			declEffects.add(stmt);
		}
	}
	const inner = found.edges.filter((e) => !e.typeOnly && !structural.has(offset(e.site))).map((e) => ({ at: offset(e.site), target: e.target, read: e.read === true }));
	// Each statement read once, here: what the closure needs of it outlives the syntax tree, which is garbage once load returns.
	const summaries = new Map<N, Statement>();
	const summary = (stmt: N): Statement => summaries.get(stmt) ?? summaries.set(stmt, { start: stmt.start, end: stmt.end, references: [...references(stmt)] }).get(stmt)!;
	return {
		file,
		text,
		ok: Boolean(found.program),
		decls: new Map([...decls].map(([name, stmt]) => [name, summary(stmt)])),
		imports,
		exports,
		reexports,
		stars,
		loads,
		effects: effects.map(summary),
		declEffects: new Set([...declEffects].map(summary)),
		inner,
		unresolved,
	};
}

async function filesIn(dir: string): Promise<string[]> {
	const out: string[] = [];
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
		const path = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...(await filesIn(path)));
		else if (entry.isFile()) out.push(path);
	}
	return out;
}

export interface ClosureStatement {
	readonly file: string;
	readonly start: number;
	readonly end: number;
	readonly name: string;
}

export interface DeclarationClosure {
	/** Each top-level statement the entries can run, as `path:offset name`, sorted. */
	readonly units: readonly string[];
	/** The same statements: the file (absolute), where each starts and ends, and the name it declares. */
	readonly statements: readonly ClosureStatement[];
	/** Files taken whole: loaded as a module namespace, opened beside a module, or not a module at all. */
	readonly files: readonly string[];
	readonly packages: Readonly<Record<string, string>>;
	/** Loads in reached code no file could be named for: a key over this closure is never reused. */
	readonly unresolved: readonly string[];
	/** The text of every unit and the bytes of every whole file, in order, for the key. */
	readonly parts: readonly (readonly [string, string | Uint8Array])[];
}

const PARSED = /\.[cm]?[jt]sx?$/;
// The key's own machinery: a cache that keys itself by its code reaches these, and they record nothing.
// Matched by their place in a checkout, so a copy of the repository (a test editing one) leaves its own machinery out too.
const OPAQUE = [fileURLToPath(import.meta.url), fileURLToPath(new URL('./code-closure.ts', import.meta.url))].map((f) => relative(ROOT, f));
const opaque = (file: string) => OPAQUE.some((rel) => file === join(ROOT, rel) || file.endsWith(`/${rel}`));

/** A folder the code reads as data, keyed by what it reads of it (`read`) in place of every file under it. */
export interface DataDir {
	readonly dir: string;
	readonly read: () => Promise<string>;
}

/** Files read for closures, each once: closures handed the same map share them. Hold it only while the files cannot change. */
export type ParsedFiles = Map<string, Promise<Parsed>>;

/**
 * The declarations `entries` (a file and top-level names in it) can run, and the code every module they load runs at load.
 * `parsed`: files already read by closures over the same tree, which this one reads from and adds to.
 */
export async function declarationClosure(entries: readonly { readonly file: string; readonly names: readonly string[] }[], parsed: ParsedFiles = new Map(), options: { readonly dirs?: readonly DataDir[]; readonly unreadLoads?: 'apart' } = {}): Promise<DeclarationClosure> {
	const dataDirs = new Map<string, DataDir>();
	const reached = new Map<string, Map<number, { node: Statement; name: string }>>();
	const loaded = new Set<string>();
	const whole = new Set<string>();
	const raw = new Set<string>();
	const packages: Record<string, string> = {};
	const unresolved = new Set<string>();
	const queue: (() => Promise<void>)[] = [];
	const exportsSeen = new Set<string>();
	const parseFile = (file: string): Promise<Parsed> => {
		let p = parsed.get(file);
		if (!p) parsed.set(file, (p = load(file)));
		return p;
	};

	// `read`: a file opened by its path (read, injected into a page, resolved) counts by its bytes, comments and all.
	const target = (t: Target, why: string, read = false): void => {
		if (t.kind === 'package') packages[t.name] = t.version;
		else if (t.kind === 'unresolved') unresolved.add(`${why}: ${t.why}`);
		else if (t.kind === 'file' && read) raw.add(t.path);
		else if (t.kind === 'file') queue.push(() => wholeFile(t.path));
		else if (t.kind === 'dir' && options.dirs?.some((d) => resolve(d.dir) === resolve(t.path))) dataDirs.set(resolve(t.path), options.dirs.find((d) => resolve(d.dir) === resolve(t.path))!);
		else if (t.kind === 'dir') queue.push(async () => {
			for (const f of await filesIn(t.path)) await wholeFile(f);
		});
	};
	const loadModule = async (file: string): Promise<Parsed | undefined> => {
		if (opaque(file)) return undefined;
		if (!PARSED.test(file)) {
			raw.add(file);
			return undefined;
		}
		const mod = await parseFile(file);
		if (loaded.has(file)) return mod;
		loaded.add(file);
		if (!mod.ok) unresolved.add(mod.unresolved[0]?.why ?? `${relative(ROOT, file)} does not parse`);
		for (const t of mod.loads) {
			if (t.kind === 'file') queue.push(() => loadModule(t.path).then(() => {}));
			else target(t, relative(ROOT, file));
		}
		// With `unreadLoads: 'apart'`, a declaration whose initializer runs code at load joins only once something reads it; the
		// caller weighs what its code changes (convert's recording keys: record-key.ts, by the module state the kind reads).
		for (const stmt of mod.effects) if (!(options.unreadLoads === 'apart' && mod.declEffects.has(stmt))) unit(mod, stmt, '(runs at load)', !mod.declEffects.has(stmt));
		return mod;
	};
	const wholeFile = async (file: string): Promise<void> => {
		if (whole.has(file)) return;
		whole.add(file);
		const mod = await loadModule(file);
		if (!mod) return;
		for (const [name, stmt] of mod.decls) unit(mod, stmt, name);
		for (const name of mod.reexports.keys()) queue.push(() => exported(file, name));
		for (const star of mod.stars) target(star, relative(ROOT, file));
	};
	// A declaration run at load but read by nothing: its calls run, the files its paths name are not read until something reads it.
	const unread = new Set<string>();
	const reads = (mod: Parsed, stmt: Statement) => {
		for (const e of mod.inner) if (e.read && e.at >= stmt.start && e.at < stmt.end) target(e.target, `${relative(ROOT, mod.file)}:${e.at}`, true);
	};
	const unit = (mod: Parsed, stmt: Statement, name: string, readsToo = true): void => {
		const units = reached.get(mod.file) ?? reached.set(mod.file, new Map()).get(mod.file)!;
		const id = `${mod.file}\0${stmt.start}`;
		if (units.has(stmt.start)) {
			if (readsToo && unread.delete(id)) reads(mod, stmt);
			return;
		}
		units.set(stmt.start, { node: stmt, name });
		for (const ref of stmt.references) queue.push(() => local(mod.file, ref));
		for (const u of mod.unresolved) if (u.at !== undefined && u.at >= stmt.start && u.at < stmt.end) unresolved.add(u.why);
		for (const e of mod.inner) if (!e.read && e.at >= stmt.start && e.at < stmt.end) target(e.target, `${relative(ROOT, mod.file)}:${e.at}`);
		if (readsToo) reads(mod, stmt);
		else unread.add(id);
	};
	const local = async (file: string, name: string): Promise<void> => {
		const mod = await loadModule(file);
		if (!mod) return;
		const decl = mod.decls.get(name);
		if (decl) return unit(mod, decl, name);
		const imp = mod.imports.get(name);
		if (!imp) return;
		if (imp.target.kind !== 'file') return target(imp.target, `${relative(ROOT, file)} ${name}`);
		if (imp.imported === '*') return wholeFile(imp.target.path);
		await exported(imp.target.path, imp.imported);
	};
	const exported = async (file: string, name: string): Promise<void> => {
		const seen = `${file}\0${name}`;
		if (exportsSeen.has(seen)) return;
		exportsSeen.add(seen);
		const mod = await loadModule(file);
		if (!mod) return;
		const localName = mod.exports.get(name);
		if (localName !== undefined) return local(file, localName);
		const re = mod.reexports.get(name);
		if (re) {
			if (re.target.kind !== 'file') return target(re.target, `${relative(ROOT, file)} ${name}`);
			return re.imported === '*' ? wholeFile(re.target.path) : exported(re.target.path, re.imported);
		}
		// `export *` never forwards `default`; a name none of them has is a missing binding, which the module's own load reports.
		if (name !== 'default') for (const star of mod.stars) if (star.kind === 'file') await exported(star.path, name);
	};

	for (const entry of entries) {
		const file = resolve(entry.file);
		if (!(await stat(file).then((s) => s.isFile(), () => false))) {
			unresolved.add(`${relative(ROOT, file)} is not a file`);
			continue;
		}
		for (const name of entry.names) {
			const mod = await loadModule(file);
			if (!mod?.decls.has(name) && !mod?.imports.has(name)) unresolved.add(`${relative(ROOT, file)} has no top-level ${name}`);
			queue.push(() => local(file, name));
		}
	}
	while (queue.length) await queue.shift()!();

	const parts: [string, string | Uint8Array][] = [];
	const units: string[] = [];
	const statements: ClosureStatement[] = [];
	for (const [file, reachedHere] of [...reached].sort(([a], [b]) => (a < b ? -1 : 1))) {
		const mod = await parseFile(file);
		for (const [start, { node, name }] of [...reachedHere].sort(([a], [b]) => a - b)) {
			units.push(`${relative(ROOT, file)}:${start} ${name}`);
			statements.push({ file, start, end: node.end, name });
			parts.push([`unit ${relative(ROOT, file)}`, mod.text.slice(start, node.end)]);
		}
	}
	const files = [...raw].sort();
	for (const file of files) parts.push([`file ${relative(ROOT, file)}`, await readFile(file)]);
	for (const [dir, data] of [...dataDirs].sort(([a], [b]) => (a < b ? -1 : 1))) parts.push([`dir ${relative(ROOT, dir)}`, await data.read()]);
	for (const [name, version] of Object.entries(packages).sort(([a], [b]) => (a < b ? -1 : 1))) parts.push([`package ${name}`, version]);
	return { units, statements, files, packages, unresolved: [...unresolved].sort(), parts };
}

/** A key over the entries' declaration closure and `extra`; unique per call when any load in it is unresolved. */
export async function declarationKey(entries: readonly { readonly file: string; readonly names: readonly string[] }[], extra: Readonly<Record<string, string>> = {}): Promise<string> {
	const closure = await declarationClosure(entries);
	const hash = createHash('sha256');
	const part = (name: string, value: string | Uint8Array) => {
		const bytes = typeof value === 'string' ? Buffer.from(value) : value;
		hash.update(`${name}\0${bytes.length}\0`).update(bytes);
	};
	for (const [name, value] of closure.parts) part(name, value);
	for (const [name, value] of Object.entries(extra).sort(([a], [b]) => (a < b ? -1 : 1))) part(`extra ${name}`, value);
	if (closure.unresolved.length) part('unresolved', `${closure.unresolved.join('\n')}\n${randomUUID()}`);
	return hash.digest('base64url').slice(0, 22);
}
