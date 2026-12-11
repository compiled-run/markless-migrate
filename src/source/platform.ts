// Which of the original's routes run code that reads the visitor's platform (navigator.platform, userAgent, userAgentData),
// from each route's module graph read with the analyzer: what convert captures a second time under other platforms.
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, extname, join, posix, relative, sep } from 'node:path';
import { openProject, resolveImport, type Project } from './files.ts';
import { parse as parseHtml } from 'parse5';
import { memberName, parseModule, walk, type N } from './js.ts';
import { matchRoute } from './pattern.ts';

/** The reads of the visitor's platform a page can show differently by: what the browser says the machine is. */
export const PLATFORM_READS: ReadonlySet<string> = new Set(['navigator.platform', 'navigator.userAgent', 'navigator.userAgentData']);

export interface PlatformRead {
	/** The module, absolute. */
	readonly file: string;
	readonly line: number;
	/** What was read: one of PLATFORM_READS. */
	readonly what: string;
}

export interface PlatformGraph {
	readonly reads: readonly PlatformRead[];
	/** Modules of the graph read (the route's own, the site's and its workspace packages'; third-party packages are not followed). */
	readonly modules: number;
	/** Imports the walk could not resolve to a file it reads, so an empty `reads` is not taken as proof. */
	readonly unresolved: readonly string[];
}

// One project per source folder: its file list and aliases, read once.
const projects = new Map<string, Promise<Project>>();
const SCRIPT = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];
const isFile = (path: string) => stat(path).then((s) => s.isFile(), () => false);
const NODE_MODULES = `${sep}node_modules${sep}`;

async function asFile(base: string): Promise<string | undefined> {
	const stripped = /\.(m?js|jsx|cjs)$/.test(base) ? base.replace(/\.(m?js|jsx|cjs)$/, '') : undefined;
	for (const candidate of [base, ...(stripped ? SCRIPT.map((e) => stripped + e) : []), ...SCRIPT.map((e) => base + e), ...SCRIPT.map((e) => join(base, `index${e}`))]) {
		if (SCRIPT.includes(extname(candidate)) && (await isFile(candidate))) return candidate;
	}
	return undefined;
}

// Every string an `exports` entry can lead to, whatever its conditions.
function targets(entry: unknown): string[] {
	if (typeof entry === 'string') return [entry];
	if (Array.isArray(entry)) return entry.flatMap(targets);
	if (entry && typeof entry === 'object') return Object.values(entry).flatMap(targets);
	return [];
}

/**
 * A workspace package's module for a subpath: of the files its `exports` (or `source`, `module`, `main`) lead to, the
 * TypeScript source when it is on disk (what the site's own bundler builds from), else any that is.
 */
async function packageEntry(dir: string, sub: string): Promise<string | undefined> {
	const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8').catch(() => '{}')) as { exports?: unknown; source?: string; module?: string; main?: string };
	const key = sub ? `./${sub}` : '.';
	let found: string[] = [];
	const exp = manifest.exports;
	if (exp && typeof exp === 'object' && !Array.isArray(exp)) {
		const map = exp as Record<string, unknown>;
		if (key in map) found = targets(map[key]);
		else {
			for (const [pattern, entry] of Object.entries(map)) {
				if (!pattern.endsWith('*')) continue;
				const prefix = pattern.slice(0, -1);
				if (key.startsWith(prefix)) found = targets(entry).map((t) => t.split('*').join(key.slice(prefix.length)));
			}
		}
	} else if (!sub) found = targets(exp);
	if (!sub) found.push(...[manifest.source, manifest.module, manifest.main].filter((v): v is string => typeof v === 'string'));
	else found.push(`./${sub}`);
	const files = (await Promise.all(found.map((t) => asFile(join(dir, t))))).filter((f): f is string => Boolean(f));
	return files.find((f) => /\.(m|c)?tsx?$/.test(f) && !f.endsWith('.d.ts')) ?? files.find((f) => !f.endsWith('.d.ts'));
}

/** A bare import: followed into a workspace package (a link out of node_modules), never into a third-party one. */
async function bare(from: string, spec: string): Promise<string | undefined | null> {
	const parts = spec.split('/');
	const name = spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]!;
	const sub = parts.slice(spec.startsWith('@') ? 2 : 1).join('/');
	for (let dir = dirname(from); ; dir = dirname(dir)) {
		const linked = join(dir, 'node_modules', name);
		const real = await realpath(linked).catch(() => undefined);
		if (real) return real.includes(NODE_MODULES) ? null : packageEntry(real, sub);
		if (dirname(dir) === dir) return undefined;
	}
}

async function resolveSpec(from: string, spec: string, root: string, project: Project): Promise<string | undefined | null> {
	if (spec.startsWith('.')) return asFile(join(dirname(from), spec));
	if (spec.startsWith('/')) return asFile(join(root, spec));
	if (/^[a-z]+:/i.test(spec)) return null;
	// The site's own aliases (tsconfig paths: `@/components/...`), as its bundler resolves them.
	if (project.aliases.some((a) => (a.exact ? spec === a.prefix : spec.startsWith(a.prefix)))) {
		const found = resolveImport(project, relative(root, from).split(sep).join('/'), spec);
		if (found) return join(root, found);
	}
	return bare(from, spec);
}

/** What a module imports, statically or with `import()` and `require()` of a literal. */
function specifiers(program: N): string[] {
	const out: string[] = [];
	walk(program, (n) => {
		if ((n.type === 'ImportDeclaration' || n.type === 'ExportNamedDeclaration' || n.type === 'ExportAllDeclaration') && typeof n.source?.value === 'string') out.push(n.source.value);
		else if (n.type === 'ImportExpression' && n.source?.type === 'Literal' && typeof n.source.value === 'string') out.push(n.source.value);
		else if (n.type === 'CallExpression' && n.callee?.type === 'Identifier' && n.callee.name === 'require' && n.arguments[0]?.type === 'Literal' && typeof n.arguments[0].value === 'string') out.push(n.arguments[0].value);
	});
	return out;
}

function readsIn(file: string, program: N, line: (offset: number) => number): PlatformRead[] {
	const out: PlatformRead[] = [];
	walk(program, (n) => {
		if (n.type !== 'MemberExpression') return;
		const name = memberName(n)?.replace(/^(window|globalThis|self)\./, '');
		if (name && PLATFORM_READS.has(name)) out.push({ file, line: line(n.start), what: name });
	});
	return out;
}

// An HTML entry's scripts: the files its <script src> name, and its inline scripts as modules of their own.
function htmlScripts(text: string): { readonly src: string[]; readonly inline: string[] } {
	const src: string[] = [];
	const inline: string[] = [];
	const visit = (node: { nodeName: string; attrs?: { name: string; value: string }[]; childNodes?: unknown[]; content?: unknown; value?: string }) => {
		if (node.nodeName === 'script') {
			const s = node.attrs?.find((a) => a.name === 'src')?.value;
			if (s) src.push(s);
			else inline.push(((node.childNodes ?? []) as { value?: string }[]).map((c) => c.value ?? '').join(''));
		}
		for (const child of (node.childNodes ?? []) as (typeof node)[]) visit(child);
	};
	visit(parseHtml(text) as unknown as Parameters<typeof visit>[0]);
	return { src, inline };
}

/**
 * The reads of the visitor's platform in the module graph of a route's source file (`root` is the site's source folder,
 * against which an HTML entry's absolute script paths resolve). The site's own modules and its workspace packages are
 * followed through static imports, re-exports, `import()` and `require()` of literals; third-party packages are not.
 */
export async function platformGraph(root: string, entry: string): Promise<PlatformGraph> {
	const project = await (projects.get(root) ?? projects.set(root, openProject(root)).get(root)!);
	const seen = new Set<string>();
	const reads: PlatformRead[] = [];
	const unresolved: string[] = [];
	const queue: string[] = [entry];
	const follow = async (from: string, spec: string) => {
		const target = await resolveSpec(from, spec, root, project);
		// A stylesheet, data or asset import (`./app.scss`, `./en.json`, `./logo.svg?url`) that no script file answers holds no code.
		const ext = extname(spec.split('?')[0]!);
		if (target === undefined && ext && !SCRIPT.includes(ext)) return;
		if (target === undefined) unresolved.push(`${from}: ${spec}`);
		else if (target && !seen.has(target)) queue.push(target);
	};
	while (queue.length) {
		const file = queue.shift()!;
		if (seen.has(file)) continue;
		seen.add(file);
		const text = await readFile(file, 'utf8').catch(() => undefined);
		if (text === undefined) {
			unresolved.push(file);
			continue;
		}
		if (/\.html?$/.test(file)) {
			const { src, inline } = htmlScripts(text);
			for (const s of src) await follow(file, s.startsWith('/') || s.startsWith('.') ? s : `./${s}`);
			for (const [i, code] of inline.entries()) {
				const mod = parseModule(`${file}#${i}.ts`, code);
				reads.push(...readsIn(file, mod.program, () => 1));
				for (const s of specifiers(mod.program)) await follow(file, s);
			}
			continue;
		}
		const mod = parseModule(file, text);
		reads.push(...readsIn(file, mod.program, mod.line));
		for (const s of specifiers(mod.program)) await follow(file, s);
	}
	return { reads, modules: seen.size, unresolved };
}

/**
 * The routes whose code reads the visitor's platform: each route's module graph from the source file of the source route
 * that serves it (an app whose one HTML page serves every route, a single-page app, from that page), and from the layouts
 * around that file (the source scan's layout components in its folder or above), which a file-system router renders around
 * the page without the page importing them. A route no source route serves is not read.
 */
export async function platformRoutes(root: string, sourceRoutes: readonly { readonly path: string; readonly file: string; readonly kind?: string }[], routes: readonly string[], components: readonly { readonly file: string; readonly kind: string }[] = []): Promise<{ readonly routes: ReadonlySet<string>; readonly unresolved: number }> {
	const pages = sourceRoutes.filter((r) => r.kind !== 'endpoint');
	const spa = pages.length === 1 && /\.html?$/.test(pages[0]!.file) ? pages[0] : undefined;
	const layouts = [...new Set(components.filter((c) => c.kind === 'layout').map((c) => c.file))];
	const graphs = new Map<string, Promise<PlatformGraph>>();
	const graphOf = (file: string) => {
		let g = graphs.get(file);
		if (!g) graphs.set(file, (g = platformGraph(root, join(root, file))));
		return g;
	};
	const around = (file: string) => {
		const dir = posix.dirname(file);
		return layouts.filter((l) => {
			const at = posix.dirname(l);
			return at === '.' || dir === at || dir.startsWith(`${at}/`);
		});
	};
	const out = new Set<string>();
	let unresolved = 0;
	for (const route of routes) {
		const source = pages.find((r) => r.path === route) ?? pages.find((r) => matchRoute(r.path, route)) ?? spa;
		if (!source) continue;
		const files = [...new Set([source.file, ...around(source.file)])];
		const found = await Promise.all(files.map(graphOf));
		unresolved += found.reduce((n, g) => n + g.unresolved.length, 0);
		if (found.some((g) => g.reads.length)) out.add(route);
	}
	return { routes: out, unresolved };
}
