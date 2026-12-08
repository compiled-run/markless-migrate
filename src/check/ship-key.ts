// A route's check is reused only while what it ships is unchanged: its served HTML as served, the code hash of every module
// it can run (the build's interaction closures), the bytes of every file the build's manifest says it can load (its packs,
// first use and render, and its stylesheets), the bytes of every other same-origin file its HTML names, the responses it
// fetched at load, OLD's HTML, and the check engine's and Markless's versions. Files are read from the build's facts and
// the HTML's parsed elements, never by scanning text. A pack's bytes count: a page's weight is part of what is checked,
// and a shared pack that grows by another route's module weighs more here too.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse, serialize, type DefaultTreeAdapterMap } from 'parse5';
import { parse as parseScript } from 'yuku';
import { engineKey } from './stage-code.ts';
import type { RouteResult } from './types.ts';

export interface ClosureRoute {
	readonly fallback?: string;
	readonly modules: ReadonlyMap<string, string>;
	/** Every file the build says the route can load: its packs (first use and render) and its stylesheets, as paths from the site's root. */
	readonly files?: readonly string[];
}

export interface Closures {
	readonly routes: ReadonlyMap<string, ClosureRoute>;
	/** Each pack the build made, by its id (stable from build to build), with a hash of its members' code: a pack whose members' code is unchanged runs the same. */
	readonly packs?: ReadonlyMap<string, string>;
	/** Each pack file, as a path from the site's root, to the pack it holds. */
	readonly packOfFile?: ReadonlyMap<string, string>;
	/** Each pack's members, by its id. */
	readonly packMembers?: ReadonlyMap<string, readonly string[]>;
}

/** The Markless build's interaction-closures asset: per route page, each module any of its consumers can run, with its code hash ('' when the build had none), and the files it can load. */
export function readClosures(source: string): Closures {
	const parsed = JSON.parse(source) as {
		readonly modules: readonly string[];
		readonly moduleHashes?: readonly string[];
		readonly closures: readonly (readonly number[])[];
		readonly routes: readonly { readonly route: string; readonly fallback?: string; readonly files?: Readonly<Record<string, readonly string[]>>; readonly consumers: readonly { readonly closure: number }[] }[];
		readonly stylesheetRoutes?: Readonly<Record<string, readonly string[]>>;
		readonly packs?: Readonly<Record<string, readonly string[]>>;
		readonly packFiles?: Readonly<Record<string, readonly string[]>>;
	};
	const sheets = new Map<string, string[]>();
	for (const [sheet, routes] of Object.entries(parsed.stylesheetRoutes ?? {})) for (const route of routes) (sheets.get(route) ?? sheets.set(route, []).get(route)!).push(sheet);
	const routes = new Map<string, ClosureRoute>();
	for (const route of parsed.routes) {
		const modules = new Map<string, string>();
		for (const consumer of route.consumers) for (const index of parsed.closures[consumer.closure] ?? []) modules.set(parsed.modules[index]!, parsed.moduleHashes?.[index] ?? '');
		const files = [...new Set([...Object.values(route.files ?? {}).flat(), ...(sheets.get(route.route) ?? [])])].map((f) => (f.startsWith('/') ? f : `/${f}`)).sort();
		routes.set(route.route, { ...(route.fallback ? { fallback: route.fallback } : {}), modules, ...(route.files || sheets.has(route.route) ? { files } : {}) });
	}
	const hashOf = new Map(parsed.modules.map((m, i) => [m, parsed.moduleHashes?.[i] ?? ''] as const));
	const packs = new Map(Object.entries(parsed.packs ?? {}).map(([id, members]) => [id, members.some((m) => !hashOf.get(m)) ? '' : createHash('sha256').update([...members].sort().map((m) => `${m} ${hashOf.get(m)}\n`).join('')).digest('base64url').slice(0, 22)] as const));
	const packOfFile = new Map(Object.entries(parsed.packFiles ?? {}).flatMap(([id, files]) => files.map((f) => [f.startsWith('/') ? f : `/${f}`, id] as const)));
	const packMembers = new Map(Object.entries(parsed.packs ?? {}).map(([id, members]) => [id, [...members]] as const));
	return { routes, packs, packOfFile, packMembers };
}

type Element = DefaultTreeAdapterMap['element'];
type ParentNode = DefaultTreeAdapterMap['parentNode'];

function elements(html: string): Element[] {
	const out: Element[] = [];
	const walk = (node: ParentNode) => {
		const children = node.nodeName === 'template' ? (node as DefaultTreeAdapterMap['template']).content.childNodes : node.childNodes;
		for (const child of children) {
			if ('tagName' in child) {
				out.push(child);
				walk(child);
			}
		}
	};
	walk(parse(html));
	return out;
}

const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name && !a.prefix)?.value;
const text = (el: Element) => el.childNodes.map((c) => ('value' in c && c.nodeName === '#text' ? c.value : '')).join('');

// The router's link table: one file for the whole site, where each link leads (other routes' code), renamed whenever any route's
// code changes. What a route does when a link is followed is the page it leads to, which the reuse audit covers.
const LINK_TABLE = '/_markless/links/';
export const isLinkTable = (raw: string) => {
	try {
		return new URL(raw, 'http://x.invalid').pathname.startsWith(LINK_TABLE);
	} catch {
		return false;
	}
};

/** An inline module's text with every import of the link table named alike, read with the analyzer. */
function linkTableAside(code: string): string {
	const found = parseScript(code, { sourceType: 'module' } as Parameters<typeof parseScript>[1]) as unknown as { program?: { body?: { type: string; source?: { start: number; end: number; value: string } }[] } };
	let out = code;
	for (const stmt of [...(found.program?.body ?? [])].reverse()) {
		if (stmt.type !== 'ImportDeclaration' || !stmt.source || !isLinkTable(stmt.source.value)) continue;
		out = `${out.slice(0, stmt.source.start)}"${LINK_TABLE}#"${out.slice(stmt.source.end)}`;
	}
	return out;
}

/**
 * The route's HTML as its key holds it, read from the parsed document and the build's facts: the import map keeps only what
 * maps to the files the build says the route can load (its other entries are other routes' code, which the page never
 * imports), and the router's link table is named alike wherever the page loads it. Everything else counts byte for byte.
 */
export function routeHtml(html: string, entry: ClosureRoute): string {
	const doc = parse(html);
	const files = entry.files ? new Set(entry.files) : undefined;
	const walk = (node: ParentNode) => {
		const children = node.nodeName === 'template' ? (node as DefaultTreeAdapterMap['template']).content.childNodes : node.childNodes;
		for (const child of children) {
			if (!('tagName' in child)) continue;
			for (const a of child.attrs) if ((a.name === 'href' || a.name === 'src') && isLinkTable(a.value)) a.value = `${LINK_TABLE}#`;
			const type = attr(child, 'type');
			const textNode = child.childNodes.find((c) => c.nodeName === '#text') as DefaultTreeAdapterMap['textNode'] | undefined;
			if (child.tagName === 'script' && textNode) {
				if (type === 'importmap' && files) {
					try {
						const map = JSON.parse(textNode.value) as { imports?: Record<string, string> };
						const imports = Object.fromEntries(Object.entries(map.imports ?? {}).filter(([, target]) => files.has(new URL(target, 'http://x.invalid').pathname)));
						textNode.value = JSON.stringify({ ...map, imports });
					} catch {}
				} else if (type === 'module') textNode.value = linkTableAside(textNode.value);
			}
			walk(child);
		}
	};
	walk(doc);
	return serialize(doc);
}

/** The route page the HTML's Markless route script names, read from the parsed document. */
export function routeFile(html: string): string | undefined {
	const script = elements(html).find((el) => el.tagName === 'script' && attr(el, 'type') === '@markless/core/route');
	if (!script) return undefined;
	try {
		const file = (JSON.parse(text(script)) as { file?: unknown }).file;
		return typeof file === 'string' ? file : undefined;
	} catch {
		return undefined;
	}
}

export function shipKey(route: string, html: string, closures: Closures | undefined, versions: Readonly<Record<string, string>>): { readonly key?: string; readonly why?: string } {
	if (!closures) return { why: 'the build has no closures file' };
	const file = routeFile(html);
	if (!file) return { why: `${route} names no Markless route in its HTML` };
	const entry = closures.routes.get(file);
	if (!entry) return { why: `${file} is not in the build's closures` };
	if (entry.fallback) return { why: `${file} has no bounded closures (fallback: ${entry.fallback})` };
	const unhashed = [...entry.modules].find(([, hash]) => !hash);
	if (unhashed) return { why: `${unhashed[0]} has no code hash in the build's closures` };
	const modules = [...entry.modules].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, code]) => `module ${id} ${code}\n`);
	return { key: reuseKey(versions, [`route ${route}\n`, ...modules, routeHtml(html, entry)]) };
}

/** The one key scheme of every reuse entry (check's routes, the probe's old side): the versions it depends on, then its parts. */
export function reuseKey(versions: Readonly<Record<string, string>>, parts: readonly string[]): string {
	const hash = createHash('sha256');
	for (const [name, value] of Object.entries(versions).sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(`version ${name} ${value}\n`);
	for (const part of parts) hash.update(part);
	return hash.digest('base64url');
}

export type Reused = RouteResult & { readonly reused: { readonly key: string; readonly checkedAt: string; readonly unfinished?: true }; readonly loads?: Record<string, string> };

/**
 * Each route's folder in a reuse store: its kept results (`result-<key>.json`), its stage rows (`rows/`) and its run-level
 * measurements (`run-stages/`), so a store keeps, fetches and prunes one route at a time (scripts/reuse-store.ts).
 */
export function routeDir(dir: string, route: string): string {
	const slug = route.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'root';
	return join(dir, `${slug}-${createHash('sha256').update(route).digest('hex').slice(0, 10)}`);
}

/** Marks a kept file used now: a store prunes what no check used for a while. */
export const touch = (path: string) => utimes(path, new Date(), new Date()).catch(() => {});

/** A kept result only when it compared the whole route: never one cut short by the network, a bot wall or `--only`. */
export async function writeReusable(dir: string, key: string, result: RouteResult & { readonly loads?: Record<string, string> }, checkedAt: string, unfinished = false): Promise<void> {
	if (result.infrastructure || result.blocked || result.only || result.reused) return;
	const at = routeDir(dir, result.route);
	await mkdir(at, { recursive: true });
	const path = join(at, `result-${key}.json`);
	await writeFile(`${path}.tmp`, JSON.stringify({ checkedAt, result, ...(unfinished ? { unfinished } : {}) }));
	await rename(`${path}.tmp`, path);
}

export async function readReusable(dir: string, route: string, key: string): Promise<Reused | undefined> {
	try {
		const path = join(routeDir(dir, route), `result-${key}.json`);
		const text = await readFile(path, 'utf8');
		await touch(path);
		const { checkedAt, result, unfinished } = JSON.parse(text) as { checkedAt: string; result: RouteResult & { loads?: Record<string, string> }; unfinished?: true };
		return { ...result, reused: { key, checkedAt, ...(unfinished ? { unfinished } : {}) } };
	} catch {
		return undefined;
	}
}

/**
 * What decides a key besides the route itself: the check engine's code (the declaration closure of `runCheck`, the code
 * every route's check and its run-level stages run, read from the files as they are, so no git and no clean checkout is
 * needed; it used to be the git trees of all of src/ and scripts/, which every converter, parts or other command's commit
 * changed) and the Markless packages the port names. Undefined when the packages are unknown, so nothing is reused.
 */
export async function shipVersions(appDir: string): Promise<Record<string, string> | undefined> {
	let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string>; pnpm?: { overrides?: Record<string, string> } };
	try {
		pkg = JSON.parse(await readFile(join(appDir, 'package.json'), 'utf8'));
	} catch {
		return undefined;
	}
	const markless = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.pnpm?.overrides })
		.filter(([name]) => name.startsWith('@markless/'))
		.sort(([a], [b]) => (a < b ? -1 : 1))
		.map(([name, spec]) => `${name}@${spec}`)
		.join(' ');
	if (!markless) return undefined;
	return { checker: await engineKey(), markless };
}

export interface ReuseSelection {
	readonly check: string[];
	readonly reused: Reused[];
	/** Routes in `check` an earlier run checked but stopped before its run-level stages: their results, to resume. */
	readonly resumed: ReadonlyMap<string, RouteResult>;
	/** Per route checked this run: its key and the extra inputs it was made from. */
	readonly keys: ReadonlyMap<string, string>;
	/** Per keyed route: what both sides serve for it, without the checker's code (the base of its stage rows' keys, stage-reuse.ts). */
	readonly served: ReadonlyMap<string, string>;
	/** Per keyed route: every module its handlers can run, with its code hash (the build's interaction closures). */
	readonly modules: ReadonlyMap<string, ReadonlyMap<string, string>>;
	/** Routes with no key, and why. */
	readonly unkeyed: ReadonlyMap<string, string>;
}

const sha = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('base64url');

// Elements whose address the page loads by itself: stylesheets, preloads, scripts, pictures.
const LOADS: Readonly<Record<string, string>> = { link: 'href', script: 'src', img: 'src', source: 'src' };

/** Every same-origin file the parsed HTML's elements load, by URL, besides what the platform serves (/_vercel/: Web Analytics, Speed Insights, never the build's). */
export function referencedFiles(html: string, origin: string): string[] {
	const out = new Set<string>();
	for (const el of elements(html)) {
		const name = LOADS[el.tagName];
		const raw = name ? attr(el, name) : undefined;
		if (!raw) continue;
		let url: URL;
		try {
			url = new URL(raw, origin);
		} catch {
			continue;
		}
		if (url.origin !== new URL(origin).origin || url.pathname.startsWith('/_vercel/') || url.pathname.startsWith(LINK_TABLE)) continue;
		out.add(url.href);
	}
	return [...out].sort();
}

/** Every file the route can load: what its HTML names, and what the build's manifest says it can load later. */
export function routeFiles(html: string, origin: string, closures: Closures | undefined): string[] {
	const file = routeFile(html);
	const listed = (file && closures?.routes.get(file)?.files) || [];
	return [...new Set([...referencedFiles(html, origin), ...listed.map((path) => new URL(path, origin).href)])].sort();
}

/** A file as the server answers it now: its status, type and bytes. A file the page names that is not there counts by that answer: it is what the page gets. Undefined only when the server does not answer. */
async function fetchHash(url: string, headers: Record<string, string>): Promise<string | undefined> {
	try {
		const res = await fetch(url, { headers, redirect: 'manual' });
		return `${res.status} ${res.headers.get('content-type') ?? ''} ${sha(new Uint8Array(await res.arrayBuffer()))}`;
	} catch {
		return undefined;
	}
}

// A browser GET of the port's own origin with nothing in it a check templated: it can be fetched again as it was.
const PLAIN_LOAD = /^(?:\d+x )?browser GET \{self\}(\/[^\s{}]*)$/;

/**
 * The responses a checked page fetched at load, fetched again now: undefined when any cannot be, a request that was not
 * a plain same-origin GET included, so a result with one is never reused.
 */
export async function loadHashes(network: readonly string[] | undefined, newOrigin: string, headers: Record<string, string>): Promise<Record<string, string> | undefined> {
	const out: Record<string, string> = {};
	for (const line of network ?? []) {
		if (/^(?:\d+x )?server /.test(line)) continue;
		const path = PLAIN_LOAD.exec(line)?.[1];
		if (!path) return undefined;
		const hash = await fetchHash(new URL(path, newOrigin).href, headers);
		if (!hash) return undefined;
		out[path] = hash;
	}
	return out;
}

/**
 * What the new app's server answers now to each GET the checked page sent it from script (RouteResult `answered`), in the
 * form the browser recorded it (browser.ts): undefined when any cannot be fetched, so a result with one is never reused.
 */
export async function answerHashes(paths: readonly string[] | undefined, newOrigin: string, headers: Record<string, string>): Promise<Record<string, string> | undefined> {
	const out: Record<string, string> = {};
	for (const path of paths ?? []) {
		try {
			const res = await fetch(new URL(path, newOrigin), { headers, redirect: 'manual' });
			out[path] = `${res.status} ${createHash('sha256').update(new Uint8Array(await res.arrayBuffer())).digest('base64url')}`;
		} catch {
			return undefined;
		}
	}
	return out;
}

/**
 * Each route's key from what NEW and OLD serve now: NEW's HTML and closures, every file NEW's HTML names outside the packs,
 * and OLD's HTML. A route whose key has a kept result, and whose load-time responses fetch as they did, is not checked again.
 */
export async function selectReusable(input: { readonly routes: readonly string[]; readonly newOrigin: string; readonly oldOrigin: string; readonly headers?: Record<string, string>; readonly closures: Closures | undefined; readonly versions: Readonly<Record<string, string>>; readonly dir: string }): Promise<ReuseSelection> {
	const headers = input.headers ?? {};
	const check: string[] = [];
	const reused: Reused[] = [];
	const resumed = new Map<string, RouteResult>();
	const keys = new Map<string, string>();
	const served = new Map<string, string>();
	const modules = new Map<string, ReadonlyMap<string, string>>();
	const unkeyed = new Map<string, string>();
	const files = new Map<string, Promise<string | undefined>>();
	const fileHash = (url: string) => files.get(url) ?? files.set(url, fetchHash(url, headers)).get(url)!;
	const page = async (origin: string, route: string, sendHeaders: boolean) => {
		const res = await fetch(new URL(route, origin), { headers: sendHeaders ? headers : {}, redirect: 'manual' });
		return { status: res.status, type: res.headers.get('content-type') ?? '', text: await res.text() };
	};
	for (const route of input.routes) {
		const fail = (why: string) => {
			unkeyed.set(route, why);
			check.push(route);
		};
		let now: { status: number; type: string; text: string }, was: { status: number; type: string; text: string };
		try {
			[now, was] = await Promise.all([page(input.newOrigin, route, true), page(input.oldOrigin, route, false)]);
		} catch (error) {
			fail(`a side did not answer: ${(error as Error).message}`);
			continue;
		}
		if (now.status !== 200 || !/html/.test(now.type)) {
			fail(`NEW answered ${now.status} ${now.type}`.trim());
			continue;
		}
		const named = routeFiles(now.text, input.newOrigin, input.closures);
		const hashes = await Promise.all(named.map(fileHash));
		const missing = named.find((_, i) => !hashes[i]);
		if (missing) {
			fail(`${missing} did not load`);
			continue;
		}
		// What NEW serves at each file OLD's page names (assets compares them: a file the old page loads must still be there).
		const oldNamed = referencedFiles(was.text, input.oldOrigin).map((url) => new URL(new URL(url).pathname + new URL(url).search, input.newOrigin).href);
		const atOld = await Promise.all(oldNamed.map(fileHash));
		if (oldNamed.some((_, i) => !atOld[i])) {
			fail('NEW did not answer for a file the old page names');
			continue;
		}
		const extra = { old: `${was.status} ${sha(was.text)}`, files: named.map((url, i) => `${url} ${hashes[i]}`).join('\n'), atOld: oldNamed.map((url, i) => `${url} ${atOld[i]}`).join('\n') };
		const { checker, options, ...rest } = input.versions;
		const shipped = shipKey(route, now.text, input.closures, { ...rest, ...extra });
		if (!shipped.key) {
			fail(shipped.why!);
			continue;
		}
		served.set(route, shipped.key);
		const entry = input.closures?.routes.get(routeFile(now.text) ?? '');
		if (entry) modules.set(route, entry.modules);
		const key = reuseKey({ checker: checker ?? '', ...(options ? { options } : {}) }, [shipped.key]);
		keys.set(route, key);
		const kept = await readReusable(input.dir, route, key);
		const loads = kept ? await loadHashes(kept.network?.new, input.newOrigin, headers) : undefined;
		const answers = kept ? await answerHashes(Object.keys(kept.answered ?? {}), input.newOrigin, headers) : undefined;
		const same = kept && kept.route === route && !kept.role && loads && kept.loads && JSON.stringify(loads) === JSON.stringify(kept.loads) && answers && JSON.stringify(answers) === JSON.stringify(kept.answered ?? {});
		if (same && kept.reused.unfinished) {
			const { reused: _, loads: __, ...result } = kept;
			resumed.set(route, result);
			check.push(route);
		} else if (same) reused.push(kept);
		else check.push(route);
	}
	return { check, reused, resumed, keys, served, modules, unkeyed };
}

/** Keeps one route as soon as it is checked, before the run's own stages (page load, navigation, shared layout) add to it: the next run resumes it and adds those. */
export async function keepFinishedRoute(dir: string, result: RouteResult, keys: ReadonlyMap<string, string>, checkedAt: string, input: { readonly newOrigin: string; readonly headers?: Record<string, string> }): Promise<void> {
	const key = !result.role || result.role === 'anonymous' ? keys.get(result.route) : undefined;
	if (!key || result.reused) return;
	const loads = await loadHashes(result.network?.new, input.newOrigin, input.headers ?? {}).catch(() => undefined);
	if (loads) await writeReusable(dir, key, { ...result, loads }, checkedAt, true);
}

/** Keeps every route this run checked under its key, for the next run, with the responses it fetched at load as they are now. */
export async function keepChecked(dir: string, routes: readonly RouteResult[], keys: ReadonlyMap<string, string>, checkedAt: string, input: { readonly newOrigin: string; readonly headers?: Record<string, string> }): Promise<number> {
	let kept = 0;
	for (const result of routes) {
		const key = !result.role || result.role === 'anonymous' ? keys.get(result.route) : undefined;
		if (!key || result.reused) continue;
		const loads = await loadHashes(result.network?.new, input.newOrigin, input.headers ?? {});
		if (!loads) continue;
		await writeReusable(dir, key, { ...result, loads }, checkedAt);
		kept++;
	}
	return kept;
}
