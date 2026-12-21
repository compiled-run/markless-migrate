import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { detectChallenge } from '../check/blocked.ts';
import { captureHttp, mime, toLocal } from '../check/capture.ts';
import { collectPage } from '../check/collect.ts';
import { blocker } from '../check/trackers.ts';
import { proposeAuth, readLoginForm, withLoginForm, type ProposedAuth } from './auth.ts';
import { scanForInventory, summarizeSource, unionRoutes, type RouteUnionEntry, type SourceInventory } from './source.ts';
import { request } from '../check/http.ts';
import { defaultEnv } from '../check/browser.ts';
import { discoverEndpoints } from '../check/endpoints.ts';
import { DEFAULT_CRAWL_BOUND, enumerateRoutes, routesToPort, type Enumeration, type PlannedRoute, type RouteSource } from './enumerate.ts';
import { routeTargets, samplePaths, type Samples } from './routes.ts';
import { signIn, stepUrl, type AuthConfig } from '../check/auth.ts';
import { ANONYMOUS } from '../check/types.ts';
import { routePath, shellRoute, type OldRouting } from '../check/hash-routes.ts';
import type { StorageState } from '../check/browser.ts';

export interface InventoryRoute {
	readonly route: string;
	readonly status: number;
	readonly redirectsTo?: string;
	readonly foundIn: readonly ('sitemap' | 'crawl' | 'hreflang' | 'sample' | 'source')[];
	readonly seo: Readonly<Record<string, string>>;
	readonly assets: readonly { url: string; type: string; status: number; contentType: string }[];
}

export interface Inventory {
	readonly version: 1;
	readonly origin: string;
	readonly generatedAt: string;
	readonly limit: number;
	readonly truncated: boolean;
	readonly routes: readonly InventoryRoute[];
	readonly locales: readonly string[];
	/** How the old app routes locales: path prefixes in use, and where / sends a browser by Accept-Language. */
	readonly localeRouting: { readonly prefixes: readonly string[]; readonly negotiation: Readonly<Record<string, string>> };
	readonly source?: SourceInventory;
	/** Crawled and source routes together; an entry known by one side only is flagged by `knownBy`. */
	readonly routeUnion?: readonly RouteUnionEntry[];
	/** Roles and the login route proposed from the source's auth guards: the starter for check --auth. */
	readonly auth?: ProposedAuth;
	/** Every route of the old site, from every source plan read (sitemaps, the link crawl, the source, robots.txt, feeds, fixed non-page paths): what check checks and the coverage dimension counts. */
	readonly allRoutes?: readonly PlannedRoute[];
	/** How far the link crawl went: pages fetched, its bound, and whether it stopped at the bound. */
	readonly crawl?: { readonly fetched: number; readonly bound: number; readonly truncated: boolean; readonly sitemaps: readonly string[]; readonly repeats?: Enumeration['repeats'] };
}

/** Every route the migration must port: the full route list, or for an older inventory the routes plan visited. */
export function plannedRoutes(inventory: Pick<Inventory, 'routes' | 'allRoutes'>): string[] {
	return inventory.allRoutes ? routesToPort(inventory.allRoutes).map((r) => r.route) : inventory.routes.map((r) => r.route);
}

export interface SourceInfo {
	readonly path: string;
	readonly framework: string;
	readonly fileRoutes: readonly string[];
}

export interface PlanOptions {
	readonly origin: string;
	readonly source?: string;
	readonly limit?: number;
	readonly browser?: Browser;
	/** A bot-protection bypass, as for check: headers and cookies go to the old app's own origin only. */
	readonly headers?: Readonly<Record<string, string>>;
	readonly cookies?: readonly { readonly name: string; readonly value: string }[];
	readonly userAgent?: string;
	/** At most this many pages fetched by the link crawl that lists every route (default 10,000). */
	readonly crawlBound?: number;
	/** Roles to crawl as besides anonymous: routes only a signed-in visitor reaches are listed too. */
	readonly auth?: AuthConfig;
	/** `.migrate/samples.json`: values for the dynamic segments of source routes no crawl reached, and the paths to port for a source pattern. */
	readonly samples?: Samples;
	/** Pages loaded at once by the browser inventory (default 1). Results are taken in the order one page would take them. */
	readonly concurrency?: number;
}

function ownHeaders(options: Pick<PlanOptions, 'headers' | 'cookies' | 'userAgent'>): Record<string, string> {
	return { ...options.headers, ...(options.cookies?.length ? { cookie: options.cookies.map((c) => `${c.name}=${c.value}`).join('; ') } : {}), ...(options.userAgent ? { 'user-agent': options.userAgent } : {}) };
}

/** A browser context that sends the bypass to the old app's own origin and nowhere else, and, like check, never loads ads or analytics: crawling must not count as visits. */
async function bypassContext(browser: Browser, origin: string, options: Pick<PlanOptions, 'headers' | 'cookies' | 'userAgent'>, storageState?: StorageState): Promise<BrowserContext> {
	const context = await browser.newContext({ ...(options.userAgent ? { userAgent: options.userAgent } : {}), ...(storageState ? { storageState } : {}) });
	if (options.cookies?.length) await context.addCookies(options.cookies.map((c) => ({ ...c, url: origin })));
	const headers = options.headers ?? {};
	const home = new URL(origin).origin;
	const blocked = blocker();
	await context.route('**/*', (route) => {
		const url = new URL(route.request().url());
		if (/^https?:$/.test(url.protocol) && blocked(url.hostname)) return route.abort('blockedbyclient');
		return url.origin === home && Object.keys(headers).length ? route.continue({ headers: { ...route.request().headers(), ...headers } }) : route.continue();
	});
	return context;
}

function routeOf(url: string, origin: string): string | undefined {
	try {
		const parsed = new URL(url, origin);
		if (parsed.origin !== new URL(origin).origin) return undefined;
		return parsed.pathname + parsed.search;
	} catch {
		return undefined;
	}
}

function cookieHeader(state: StorageState, origin: string): string {
	const host = new URL(origin).hostname;
	return state.cookies.filter((c) => host === c.domain.replace(/^\./, '') || host.endsWith(`.${c.domain.replace(/^\./, '')}`)).map((c) => `${c.name}=${c.value}`).join('; ');
}

/** Same-origin links of every page a signed-in visitor reaches from the seeds, loaded in the browser (an app that draws its links on the client shows them only there). */
/** Where a route loads: a hash-routed app's from its shell at `/`, in the hash (`/#/contacts`). */
const loadUrl = (route: string, origin: string, routing: OldRouting | undefined) => new URL(shellRoute(route, routing) ? `/#${route}` : route, origin).href;

/** The route a link or an address names: on a hash-routed app, the one in its hash (`/#/contacts` is `/contacts`). */
const linkRoute = (link: string, origin: string, routing: OldRouting | undefined) => routeOf((routing ? routePath(new URL(link, origin).href, routing) : link).split('#')[0]!, origin);

async function crawlAs(browser: Browser, origin: string, options: PlanOptions, state: StorageState, seeds: readonly string[], limit: number, routing?: OldRouting): Promise<string[]> {
	const found = new Set(seeds);
	const queue = [...found];
	const context = await bypassContext(browser, origin, options, state);
	try {
		const page = await context.newPage();
		for (let i = 0; i < queue.length && i < limit; i++) {
			const navigation = await page.goto(loadUrl(queue[i]!, origin, routing), { waitUntil: 'load' }).catch(() => null);
			if (!navigation) continue;
			await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
			const collected = await page.evaluate(collectPage, { origin, full: false }).catch(() => ({ links: [] as string[] }));
			for (const link of [page.url(), ...collected.links]) {
				const target = linkRoute(link, origin, routing);
				if (target !== undefined && !found.has(target) && !/(log|sign)-?out/i.test(target)) {
					found.add(target);
					queue.push(target);
				}
			}
		}
	} finally {
		await context.close();
	}
	return [...found];
}

async function text(url: string, headers: Record<string, string> = {}): Promise<string | undefined> {
	try {
		const response = await request(url, { headers });
		return response.ok ? await response.text() : undefined;
	} catch {
		return undefined;
	}
}

// Sitemap URLs name the production host; only their paths apply to the origin being planned.
export async function sitemapRoutes(origin: string, headers: Record<string, string> = {}): Promise<string[]> {
	const robots = (await text(new URL('/robots.txt', origin).href, headers)) ?? '';
	const maps = robots.split('\n').flatMap((line) => {
		const match = line.match(/^\s*sitemap:\s*(\S+)/i);
		return match ? [new URL(match[1]!, origin).pathname] : [];
	});
	const queue = [...new Set(maps.length ? maps : ['/sitemap.xml'])];
	const routes: string[] = [];
	for (let i = 0; i < queue.length && i < 50; i++) {
		const xml = await text(new URL(queue[i]!, origin).href, headers);
		if (!xml) continue;
		const isIndex = /<sitemapindex[\s>]/.test(xml);
		for (const match of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
			const path = new URL(match[1]!.replace(/&amp;/g, '&')).pathname + new URL(match[1]!.replace(/&amp;/g, '&')).search;
			if (isIndex) queue.push(path);
			else routes.push(path);
		}
	}
	return [...new Set(routes)];
}

async function walk(dir: string): Promise<string[]> {
	const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
	const files = await Promise.all(
		entries.map((entry) => {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) return entry.name === 'node_modules' || entry.name.startsWith('.') ? [] : walk(path);
			return [path];
		}),
	);
	return files.flat();
}

export async function inspectSource(path: string): Promise<SourceInfo> {
	const pkg = JSON.parse(await readFile(join(path, 'package.json'), 'utf8').catch(() => '{}')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
	const deps = { ...pkg.dependencies, ...pkg.devDependencies };
	const framework = ['next', 'nuxt', 'astro', '@sveltejs/kit', '@remix-run/react', 'react-router', 'vite'].find((name) => name in deps) ?? 'unknown';
	const fileRoutes: string[] = [];
	if (framework === 'next') {
		for (const appDir of ['app', 'src/app']) {
			for (const file of await walk(join(path, appDir))) {
				if (!/[\\/](page|route)\.(t|j)sx?$/.test(file)) continue;
				const segments = relative(join(path, appDir), dirname(file)).split(sep).filter((s) => s && !/^\(.*\)$/.test(s) && !s.startsWith('@'));
				fileRoutes.push(`/${segments.join('/')}`);
			}
		}
	} else {
		for (const file of await walk(path)) {
			if (file.endsWith('.html') && !relative(path, file).startsWith('dist')) fileRoutes.push(`/${relative(path, file).split(sep).join('/')}`.replace(/index\.html$/, ''));
		}
	}
	return { path, framework, fileRoutes: [...new Set(fileRoutes)].sort() };
}

/** The source scan, with the framework and file routes older readers of the inventory expect. */
export async function readSource(path: string): Promise<SourceInventory> {
	const info = await inspectSource(path);
	const source = await scanForInventory(path, info.fileRoutes);
	return { ...source, framework: source.framework ?? (info.framework === 'unknown' ? null : info.framework) };
}

export async function plan(options: PlanOptions): Promise<Inventory> {
	const { origin } = options;
	const limit = options.limit ?? 100;
	const browser = options.browser ?? (await chromium.launch());
	const found = new Map<string, Set<InventoryRoute['foundIn'][number]>>();
	const note = (route: string, how: InventoryRoute['foundIn'][number]) => {
		const set = found.get(route) ?? new Set();
		set.add(how);
		found.set(route, set);
	};
	const own = ownHeaders(options);
	const source = options.source ? await readSource(options.source) : undefined;
	// A hash-routed app serves one page, its shell at `/`, and its routes in the hash: each route is loaded at `/#<route>`
	// and found in the browser, since no request for a path shows one; the source's static routes are loaded too.
	const routing = source?.routing;
	const shell = (route: string) => shellRoute(route, routing);
	note('/', 'crawl');
	if (routing) for (const r of source!.routes) if (r.kind === 'page' && !r.dynamic) note(r.path, 'source');
	for (const route of await sitemapRoutes(origin, own)) note(route, 'sitemap');
	for (const route of samplePaths(options.samples ?? {})) note(route, 'sample');
	const routes: InventoryRoute[] = [];
	const done = new Set<string>();
	try {
		const context = await bypassContext(browser, origin, options);
		const width = Math.max(1, options.concurrency ?? 1);
		const began = performance.now();
		const pages = await Promise.all(Array.from({ length: width }, () => context.newPage()));
		const free = [...pages];
		const waiting: ((page: Page) => void)[] = [];
		const take = () => free.pop() ?? new Promise<Page>((r) => waiting.push(r));
		const give = (page: Page) => (waiting.length ? waiting.shift()!(page) : free.push(page));
		// What one route's load shows, read ahead of its turn; nothing it finds is noted until the route's turn comes.
		type Collected = Awaited<ReturnType<typeof collectPage>>;
		type Inspected = { readonly route: string; readonly http: Awaited<ReturnType<typeof captureHttp>>; readonly away?: string; readonly assets?: InventoryRoute['assets'][number][]; readonly collected?: Collected; readonly routed?: string };
		const inspect = async (route: string): Promise<Inspected> => {
			const page = await take();
			try {
				const http = await captureHttp(origin, shell(route) ? '/' : route, own);
				const assets: InventoryRoute['assets'][number][] = [];
				const onResponse = (response: import('playwright').Response) => {
					const type = response.request().resourceType();
					if (['image', 'font', 'stylesheet', 'script', 'media'].includes(type)) {
						assets.push({ url: toLocal(response.url(), origin), type, status: response.status(), contentType: mime(response.headers()['content-type']) });
					}
				};
				page.on('response', onResponse);
				try {
					const navigation = await page.goto(loadUrl(route, origin, routing), { waitUntil: 'load' });
					// A route that redirects to another site (/discord -> discord.gg) is the old app's redirect; that site is not the old app.
					if (new URL(page.url()).origin !== new URL(origin).origin) return { route, http, away: page.url() };
					const wall = navigation && detectChallenge({ status: navigation.status(), headers: await navigation.allHeaders(), body: (await navigation.text().catch(() => '')).slice(0, 256 * 1024) });
					if (wall) throw new Error(`plan was stopped by ${wall.vendor} on ${route} (${navigation!.status()}, ${wall.evidence}): plan a staging URL, or pass the bypass with --header, --cookie or --user-agent`);
					await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
					page.off('response', onResponse);
					// The shell's router sends a visitor on in the hash (a signed-out visitor to `/#/login`).
					const shown = routing ? linkRoute(page.url(), origin, routing) : undefined;
					if (shown !== undefined && shown !== route) return { route, http, assets, collected: await page.evaluate(collectPage, { origin, full: false }), routed: shown };
					return { route, http, assets, collected: await page.evaluate(collectPage, { origin, full: false }) };
				} finally {
					page.off('response', onResponse);
				}
			} finally {
				give(page);
			}
		};
		const ahead = new Map<string, ReturnType<typeof inspect>>();
		const read = (route: string) => {
			let got = ahead.get(route);
			if (!got) {
				got = inspect(route);
				got.catch(() => {});
				ahead.set(route, got);
			}
			return got;
		};
		while (routes.length < limit) {
			const route = [...found.keys()].find((r) => !done.has(r));
			if (route === undefined) break;
			done.add(route);
			let started = 0;
			for (const next of found.keys()) {
				if (started >= width) break;
				if (done.has(next) || ahead.has(next)) continue;
				read(next);
				started++;
			}
			const result = await read(route);
			ahead.delete(route);
			const { http } = result;
			if (result.away !== undefined) {
				routes.push({ route, status: http.chain[0]!.status, redirectsTo: result.away, foundIn: [], seo: {}, assets: [] });
				continue;
			}
			const collected = result.collected!;
			const assets = result.assets!;
			const last = http.chain.at(-1)!;
			for (const link of collected.links) {
				const target = linkRoute(link, origin, routing);
				if (target !== undefined) note(target, 'crawl');
			}
			for (const [key, href] of Object.entries(collected.seo)) {
				if (!key.startsWith('hreflang:')) continue;
				const target = routeOf(href.replace('{origin}', origin), origin) ?? new URL(href.replace('{origin}', origin)).pathname;
				note(target, 'hreflang');
			}
			if (!shell(route) && last.url !== route) note(last.url, 'crawl');
			if (result.routed) note(result.routed, 'crawl');
			routes.push({
				route,
				status: http.chain[0]!.status,
				...(result.routed ? { redirectsTo: result.routed } : !shell(route) && http.chain.length > 1 ? { redirectsTo: last.url } : {}),
				foundIn: [],
				seo: collected.seo,
				assets,
			});
		}
		await Promise.allSettled(ahead.values());
		process.stderr.write(`plan: ${routes.length} routes loaded in the browser in ${Math.round((performance.now() - began) / 1000)} s, ${width} at a time\n`);
		await context.close();
	} finally {
		if (!options.browser) await browser.close();
	}
	const locales = new Set<string>();
	for (const route of routes) {
		for (const [key, value] of Object.entries(route.seo)) {
			if (key === 'html:lang') locales.add(value);
			else if (key.startsWith('hreflang:') && key !== 'hreflang:x-default') locales.add(key.slice('hreflang:'.length));
		}
	}
	const sortedLocales = [...locales].sort();
	const prefixes = sortedLocales.filter((locale) => routes.some((r) => r.route === `/${locale}` || r.route.startsWith(`/${locale}/`)));
	const landing: Record<string, string> = {};
	for (const locale of sortedLocales) landing[locale] = (await captureHttp(origin, '/', { ...own, 'accept-language': locale })).chain.at(-1)!.url;
	const negotiation = new Set(Object.values(landing)).size > 1 ? landing : {};
	const seeds = new Map<string, RouteSource[]>([...found].filter(([route]) => !shell(route)).map(([route, how]) => [route, [...how]]));
	const enumeration = await enumerateRoutes(origin, { headers: own, bound: options.crawlBound ?? DEFAULT_CRAWL_BOUND, seeds });
	const listed = new Map(enumeration.routes.map((r) => [r.route, r]));
	// The shell answers every route of a hash-routed app; what the browser found there is listed as the shell's page.
	const home = enumeration.routes.find((r) => r.route === '/');
	const shellPage = (route: string, sources: RouteSource[]): PlannedRoute => ({ ...(home ?? { status: 200, contentType: 'text/html' }), route, sources });
	if (routing) for (const [route, how] of found) if (shell(route) && !listed.has(route)) listed.set(route, shellPage(route, [...how]));
	const add = (route: string, how: RouteSource) => {
		const known = listed.get(route);
		listed.set(route, known ? (known.sources.includes(how) ? known : { ...known, sources: [...known.sources, how].sort() }) : shell(route) ? shellPage(route, [how]) : { route, sources: [how] });
	};
	const crawled = [...found.keys(), ...routesToPort(enumeration.routes).map((r) => r.route)].map((r) => r.split(/[?#]/)[0]!);
	const union = source ? unionRoutes([...new Set(crawled)], source.routes) : [];
	const fromSource = source ? routeTargets({ routes: [], routeUnion: union, source } as unknown as Inventory, options.samples) : undefined;
	for (const entry of union) if (entry.knownBy.includes('source')) for (const path of entry.crawled) add(path, 'source');
	for (const path of fromSource?.pages ?? []) add(path, 'source');
	const byRole = new Map<string, Set<string>>();
	const anonymous = new Set(listed.keys());
	if (options.auth) {
		const roleBrowser = options.browser ?? (await chromium.launch());
		try {
			for (const [name, spec] of Object.entries(options.auth.roles)) {
				const state = await signIn(roleBrowser, defaultEnv(origin, { ...(options.headers ? { headers: { ...options.headers } } : {}), ...(options.cookies?.length ? { cookies: options.cookies } : {}), ...(options.userAgent ? { userAgent: options.userAgent } : {}), ...(source?.routing ? { routing: source.routing } : {}) }), 'old', name, spec, options.auth.dir);
				const seen = new Set<string>();
				for (const route of await crawlAs(roleBrowser, origin, options, state, [...listed.keys()].filter((r) => !/\.[a-z0-9]+$/i.test(r)), limit, routing)) seen.add(route.split('#')[0]!);
				const signed = await enumerateRoutes(origin, { headers: { ...own, cookie: [own.cookie, cookieHeader(state, origin)].filter(Boolean).join('; ') }, bound: options.crawlBound ?? DEFAULT_CRAWL_BOUND, seeds: new Map([...seen].filter((r) => !shell(r)).map((r) => [r, ['crawl'] as RouteSource[]])) });
				const facts = new Map(signed.routes.map((r) => [r.route, r]));
				for (const r of routesToPort(signed.routes)) seen.add(r.route);
				byRole.set(name, seen);
				for (const route of seen) {
					const fact = facts.get(route);
					if (!listed.has(route)) listed.set(route, shell(route) ? shellPage(route, ['crawl']) : fact && routesToPort([fact]).length ? { ...fact, sources: ['crawl'] } : { route, sources: ['crawl'] });
				}
			}
		} finally {
			if (!options.browser) await roleBrowser.close();
		}
	}
	const pages = [...listed.values()].filter((r) => r.status === undefined || (r.status < 400 && /html/.test(r.contentType ?? 'text/html'))).map((r) => r.route);
	for (const path of await discoverEndpoints(defaultEnv(origin, { headers: own }), pages, fromSource?.endpoints ?? [])) add(path, 'endpoint');
	let auth = source ? proposeAuth(source.authGuards, source.routes, union, routes.find((r) => r.route === '/')?.redirectsTo) : undefined;
	if (auth?.loginRoute) {
		const formBrowser = options.browser ?? (await chromium.launch());
		try {
			auth = withLoginForm(auth, await readLoginForm(formBrowser, stepUrl(auth.loginRoute, origin, source?.routing), (b) => bypassContext(b, origin, options)));
		} finally {
			if (!options.browser) await formBrowser.close();
		}
	}
	return {
		version: 1,
		origin,
		generatedAt: new Date().toISOString(),
		limit,
		truncated: [...found.keys()].some((r) => !done.has(r)),
		routes: routes.map((r) => ({ ...r, foundIn: [...found.get(r.route)!].sort() })).sort((a, b) => a.route.localeCompare(b.route)),
		locales: sortedLocales,
		localeRouting: { prefixes, negotiation },
		...(source ? { source, routeUnion: union } : {}),
		...(auth ? { auth } : {}),
		allRoutes: [...listed.values()].map((r) => {
			const roles = [...byRole].filter(([, seen]) => seen.has(r.route)).map(([name]) => name);
			return roles.length ? { ...r, roles: anonymous.has(r.route) ? [ANONYMOUS, ...roles] : roles } : r;
		}).sort((a, b) => a.route.localeCompare(b.route)),
		crawl: { fetched: enumeration.fetched, bound: enumeration.bound, truncated: enumeration.truncated, sitemaps: enumeration.sitemaps, ...(enumeration.repeats.length ? { repeats: enumeration.repeats } : {}) },
	};
}

export async function writeInventory(inventory: Inventory, dir: string): Promise<string> {
	await mkdir(dir, { recursive: true });
	const path = join(dir, 'inventory.json');
	await writeFile(path, `${JSON.stringify(inventory, null, '\t')}\n`);
	return path;
}

export function summarizeInventory(inventory: Inventory): string {
	const lines: string[] = [];
	if (inventory.allRoutes) {
		const port = routesToPort(inventory.allRoutes);
		const by = new Map<string, number>();
		for (const r of port) for (const how of r.sources) by.set(how, (by.get(how) ?? 0) + 1);
		const broken = inventory.allRoutes.length - port.length;
		lines.push(`${port.length} routes on the old site to port, from ${[...by].map(([how, n]) => `${how} ${n}`).join(', ')}${broken ? `; ${broken} linked or listed paths the old site answers with an error, left out` : ''}`);
		const signedOnly = port.filter((r) => r.roles && !r.roles.includes(ANONYMOUS));
		if (signedOnly.length) lines.push(`  ${signedOnly.length} of them reached only signed in (${[...new Set(signedOnly.flatMap((r) => r.roles!))].join(', ')})`);
		if (inventory.crawl) lines.push(`  link crawl fetched ${inventory.crawl.fetched} pages${inventory.crawl.truncated ? `, and STOPPED at its bound of ${inventory.crawl.bound}: raise --crawl-limit, routes linked only from the pages left unfetched are not listed` : ', and every link was followed'}${inventory.crawl.sitemaps.length ? `; sitemaps read: ${inventory.crawl.sitemaps.join(', ')}` : '; no sitemap found'}`);
		for (const r of inventory.crawl?.repeats ?? []) lines.push(`  ${r.route} shows what ${r.sameAs} shows apart from its numbers, and links on to ${r.next}: pagination past its last page, not followed further`);
	}
	lines.push(`${inventory.routes.length} routes inventoried in the browser (SEO, assets, locales) on ${inventory.origin}${inventory.truncated ? ` (stopped at the limit of ${inventory.limit}; check still checks every route above)` : ''}`);
	for (const r of inventory.routes) {
		lines.push(`  ${String(r.status).padEnd(4)}${r.route}${r.redirectsTo ? ` -> ${r.redirectsTo}` : ''}${r.seo.title ? `  "${r.seo.title}"` : ''}`);
	}
	lines.push(`Locales: ${inventory.locales.join(', ') || '(none declared)'}`);
	if (inventory.localeRouting.prefixes.length) lines.push(`Locale prefixes: ${inventory.localeRouting.prefixes.map((p) => `/${p}`).join(', ')}`);
	const negotiated = Object.entries(inventory.localeRouting.negotiation);
	if (negotiated.length) lines.push(`Accept-Language at /: ${negotiated.map(([locale, to]) => `${locale} -> ${to}`).join(', ')}`);
	if (inventory.auth) {
		lines.push(`Roles to check (from auth guards): ${Object.keys(inventory.auth.roles).join(', ')}, and anonymous; login at ${inventory.auth.loginRoute ?? '(not found: set loginRoute)'}`);
		for (const guarded of inventory.auth.guards) lines.push(`  ${guarded}`);
	}
	return `${lines.join('\n')}\n${inventory.source ? summarizeSource(inventory.source, inventory.routeUnion) : ''}`;
}
