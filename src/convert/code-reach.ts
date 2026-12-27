import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseModule } from './built-classes.ts';

// biome-ignore lint/suspicious/noExplicitAny: ESTree from yuku and yuku-tsrx, walked generically
type Node = any;

/** A test of the page's path: the pattern itself, or the function (by its name in `from`, a module's path) that applies one. */
type PathTest = RegExp | { readonly from: string; readonly name: string };

export interface Load {
	readonly file: string;
	/** For an `import()` in the branch of `if (isPreview(location.pathname))`: only a page whose path passes every one runs it. */
	readonly tests: readonly PathTest[];
}

/** What a module's syntax tree says it loads, and the path tests it declares: a function of one parameter returning `/…/.test(parameter)`. */
export interface ModuleLoads {
	readonly loads: readonly Load[];
	readonly pathTests: ReadonlyMap<string, RegExp>;
}

const FUNCTIONS = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration']);

/** The pattern of `/…/.test(<argument>)` where `isArgument` accepts the argument. One with g or y keeps state between tests, so its answer is not the path's alone. */
function patternOf(call: Node, isArgument: (node: Node) => boolean): RegExp | undefined {
	const callee = call?.type === 'CallExpression' && call.arguments.length === 1 && isArgument(call.arguments[0]) ? call.callee : undefined;
	if (callee?.type !== 'MemberExpression' || callee.computed || callee.property.name !== 'test' || !callee.object.regex || /[gy]/.test(callee.object.regex.flags)) return undefined;
	return new RegExp(callee.object.regex.pattern, callee.object.regex.flags);
}

function pathTestOf(fn: Node): RegExp | undefined {
	if (!FUNCTIONS.has(fn?.type) || fn.async || fn.generator || fn.params.length !== 1 || fn.params[0].type !== 'Identifier') return undefined;
	const body = fn.body.type !== 'BlockStatement' ? fn.body : fn.body.body.length === 1 && fn.body.body[0].type === 'ReturnStatement' ? fn.body.body[0].argument : undefined;
	return patternOf(body, (a) => a.type === 'Identifier' && a.name === fn.params[0].name);
}

export function moduleLoads(program: Node, file: string): ModuleLoads {
	const at = (source: string) => resolve(dirname(file), source);
	const pathTests = new Map<string, RegExp>();
	const imported = new Map<string, { from: string; name: string }>();
	const declared = new Map<string, number>();
	const found: { source: string; conditions: readonly Node[] }[] = [];
	const declare = (pattern: Node): void => {
		if (!pattern || typeof pattern !== 'object') return;
		if (Array.isArray(pattern)) return pattern.forEach(declare);
		if (pattern.type === 'Identifier') declared.set(pattern.name, (declared.get(pattern.name) ?? 0) + 1);
		for (const key of Object.keys(pattern)) if (key !== 'parent' && key !== 'typeAnnotation') declare(pattern[key]);
	};
	const visit = (node: Node, conditions: readonly Node[]): void => {
		if (!node || typeof node !== 'object') return;
		if (Array.isArray(node)) {
			for (const child of node) visit(child, conditions);
			return;
		}
		if (node.type === 'ImportDeclaration') {
			for (const s of node.specifiers) {
				declare(s.local);
				if (s.type === 'ImportSpecifier' && s.imported.type === 'Identifier') imported.set(s.local.name, { from: at(node.source.value), name: s.imported.name });
			}
			if (node.importKind !== 'type') found.push({ source: node.source.value, conditions });
			return;
		}
		if ((node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') && node.source && node.exportKind !== 'type') found.push({ source: node.source.value, conditions });
		if (node.type === 'ImportExpression' && typeof node.source?.value === 'string') found.push({ source: node.source.value, conditions });
		if (node.type === 'VariableDeclarator' || node.type === 'FunctionDeclaration') {
			declare(node.id);
			const test = node.id?.type === 'Identifier' ? pathTestOf(node.type === 'FunctionDeclaration' ? node : node.init) : undefined;
			if (test) pathTests.set(node.id.name, test);
		}
		if (FUNCTIONS.has(node.type)) declare(node.params);
		if (node.type === 'CatchClause') declare(node.param);
		if (node.type === 'IfStatement') {
			visit(node.test, conditions);
			visit(node.consequent, [...conditions, node.test]);
			visit(node.alternate, conditions);
			return;
		}
		for (const key of Object.keys(node)) if (key !== 'parent' && typeof node[key] === 'object') visit(node[key], conditions);
	};
	visit(program, []);
	// A name declared twice may mean another thing where it is read.
	const isPath = (node: Node) => node.type === 'MemberExpression' && !node.computed && node.property.name === 'pathname' && node.object.type === 'Identifier' && node.object.name === 'location' && !declared.has('location');
	const testsOf = (condition: Node): PathTest[] => {
		if (condition.type === 'LogicalExpression' && condition.operator === '&&') return [...testsOf(condition.left), ...testsOf(condition.right)];
		const pattern = patternOf(condition, isPath);
		if (pattern) return [pattern];
		const name = condition.type === 'CallExpression' && condition.callee.type === 'Identifier' && condition.arguments.length === 1 && isPath(condition.arguments[0]) ? condition.callee.name : undefined;
		if (!name || declared.get(name) !== 1) return [];
		const test = pathTests.get(name) ?? imported.get(name);
		return test ? [test] : [];
	};
	return {
		loads: found.filter((f) => typeof f.source === 'string' && f.source.startsWith('.')).map((f) => ({ file: at(f.source), tests: f.conditions.flatMap(testsOf) })),
		pathTests: new Map([...pathTests].filter(([name]) => declared.get(name) === 1)),
	};
}

export async function readModule(file: string): Promise<{ file: string; text: string } | undefined> {
	for (const candidate of [file, `${file}.ts`, `${file}.tsui`, `${file}/index.ts`]) {
		const text = await readFile(candidate, 'utf8').catch(() => undefined);
		if (text !== undefined) return { file: candidate, text };
	}
	return undefined;
}

/** The paths a page of these routes can be open at, for `opens`: with the slash at the end and without. */
export function pathsOf(routes: Iterable<string>): string[] {
	return [...routes].flatMap((route) => {
		const path = new URL(route, 'http://route.invalid').pathname.replace(/(.)\/$/, '$1');
		return path === '/' ? [path] : [path, `${path}/`];
	});
}

/** Whether a page open at one of `paths` can run `load`. A test that cannot be read opens it, and so does no paths: a page any path can show. */
export function opener(): (load: Load, paths: readonly string[] | undefined) => Promise<boolean> {
	const declared = new Map<string, Promise<ReadonlyMap<string, RegExp> | undefined>>();
	const pathTests = (file: string) => {
		if (!declared.has(file)) declared.set(file, readModule(file).then((m) => { const program = m && parseModule(m.file, m.text); return program && moduleLoads(program, m.file).pathTests; }));
		return declared.get(file)!;
	};
	return async (load, paths) => {
		if (!paths || !load.tests.length) return true;
		const patterns = await Promise.all(load.tests.map(async (t) => (t instanceof RegExp ? t : (await pathTests(t.from))?.get(t.name))));
		return paths.some((path) => patterns.every((p) => !p || p.test(path)));
	};
}
