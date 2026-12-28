// Before every page and endpoint: GoTrue's own sign-up address (the original's e2e spec signs up through
// supabase-js against VITE_SUPABASE_URL, which points here), and the guard ra-core's <Admin requireAuth> keeps in the
// browser: a signed-out visitor on a page behind sign-in goes to /login, and to /sign-up while no user exists.
import type { MiddlewareHttpContext } from '@markless/router';
import { serverFetch } from 'nitro/app';
import { AuthError, isInitialized, signUp } from '../server/auth.ts';
import { configurationOf, mobileRequest, saleOf } from '../server/client.ts';
import { db } from '#db';
import { buildHeader, isPiece, ofAnotherBuild } from '../lib/build.ts';
import { sortedAgain } from '../lib/company-sort.ts';
import { cutDeals, cutMain, rowsHeader } from '../lib/only-rows.ts';
import '../server/agent.ts';
import '../server/zone.ts';

const OPEN = /^\/(login|sign-up|sign-up\/confirm|forgot-password|set-password|auth-callback)\/?$/;
/** A file asked for that is not there: those that are never come this far. Its page would be one for who is signed in. */
const FILE = /^\/(?!(api|_markless|@|node_modules|contacts|companies|deals|sales)\b).*\.[a-z0-9]+$/i;
const NOT_PAGES = /^\/(api|assets|_markless|@|node_modules|favicons|logos|img)\b|\.[a-z0-9]+$/i;

export default async function request(http: MiddlewareHttpContext) {
	const { url, request } = http;
	const path = url.pathname;
	if (path === '/auth/v1/signup' && request.method === 'POST') return gotrueSignUp(request);
	if (import.meta.env.PROD && request.method === 'GET' && FILE.test(path)) return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
	if (request.method !== 'GET' || NOT_PAGES.test(path)) return;
	// A piece of a page for a tab of another build, or of one that did not say: it loads the whole page instead.
	if (ofAnotherBuild(request)) return new Response(null, { status: 409, headers: { 'cache-control': 'no-store' } });
	const guesses = guessed(request.headers);
	if (guesses.length) return firstVisit(request, guesses);
	// SignupPage.tsx: only the first user signs up; from then on its address leads to the sign-in page.
	if (/^\/sign-up\/?$/.test(path) && (await isInitialized(db()))) return goTo('/login');
	if (OPEN.test(path)) return;
	// Every page needs the configuration: it comes with the session, and is only shown to who has one.
	if (db().together) configurationOf(request).catch(() => {});
	const record = db().together ? recordThere(path) : undefined;
	record?.catch(() => {});
	const sale = await saleOf(request);
	if (sale && isPiece(request) && url.searchParams.has('of')) return shownOf(url, request);
	if (sale && request.headers.has(rowsHeader()) && path.startsWith('/deals/ahead/')) return dealsAhead(request);
	if (sale) {
		const elsewhere = await whereTo(path, sale, request, record);
		// Sorted for this once.
		if (!elsewhere && !sortedAgain(request.headers.get('cookie') ?? '')) keepAWhile(http);
		return elsewhere;
	}
	const to = (await isInitialized(db())) ? '/login' : '/sign-up';
	return new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store' } });
}

/** For a page that is read here: not packed, as the Node server packs what a browser asks for. */
function readable(request: Request): Headers {
	const headers = new Headers(request.headers);
	headers.delete('accept-encoding');
	return headers;
}

/** The deals' dialogs, out of their page. Not kept: lib/deal-ahead.ts has them. */
async function dealsAhead(request: Request): Promise<Response> {
	const headers = readable(request);
	headers.delete(rowsHeader());
	const res = await serverFetch(new Request(request.url, { headers, redirect: 'manual' }));
	if (res.status !== 200) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
	return new Response(cutDeals(await res.text()), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/** What is seen of some pages, asked for before one is pressed (lib/page-ahead.ts). One that is not there is left out. */
async function shownOf(url: URL, request: Request): Promise<Response> {
	const paths = (url.searchParams.get('of') ?? '').split(',').filter((path) => /^\/(contacts|companies)\/\d{1,9}\/show$/.test(path)).slice(0, 6);
	const pages = await Promise.all(paths.map(async (path) => {
		const res = await serverFetch(new Request(new URL(`/_markless/fragment${path}`, request.url), { headers: readable(request), redirect: 'manual' }));
		return [path, res.status === 200 ? cutMain(await res.text()) : ''] as const;
	}));
	return Response.json(Object.fromEntries(pages.filter(([, html]) => html)), { headers: { 'cache-control': 'no-store' } });
}

/** The visitor's browser keeps a page it changed to for as long as the router keeps one fetched ahead (30 s), so going back and
 * forth asks the server for nothing. All a page is drawn from besides the database is in the cookies, and so is the time of this
 * browser's last write (server/http.ts): a page from before either is not used again. Someone else's change shows at most 30 s
 * late, as in a page fetched ahead. Not a whole document (a reload shows what is new), nor a page drawn again in place
 * (lib/refresh.ts ends its address with `&`). */
function keepAWhile({ request, response, url }: MiddlewareHttpContext): void {
	if (!isPiece(request) || url.search.endsWith('&')) return;
	response.headers.set('cache-control', 'private, max-age=30');
	response.headers.set('vary', `cookie, ${buildHeader()}`);
}

/** What the boot script (document.tsui) puts in cookies, guessed for a browser that has not sent them yet: the admin for its
 * window's width, by its user agent, and the time zone, the server's own. */
function guessed(headers: Headers): string[] {
	const sent = headers.get('cookie') ?? '';
	const missing = (name: string) => !new RegExp(`(?:^|;\\s*)${name}=`).test(sent);
	const out: string[] = [];
	if (missing('atomic_mobile')) out.push(`atomic_mobile=${mobileRequest(headers) ? 1 : 0}`);
	// Asked for only when needed: a runtime that just started takes milliseconds to answer.
	if (missing('atomic_zone')) out.push(`atomic_zone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`);
	return out;
}

/** The page as drawn for the guesses, which it brings along: where they are right the script finds nothing to do. */
async function firstVisit(request: Request, guesses: string[]): Promise<Response> {
	const headers = new Headers(request.headers);
	headers.set('cookie', [headers.get('cookie'), ...guesses].filter(Boolean).join('; '));
	const res = await serverFetch(new Request(request.url, { headers, redirect: 'manual' }));
	const out = new Response(res.body, { status: res.status, headers: res.headers });
	for (const cookie of guesses) out.headers.append('set-cookie', `${cookie}; Path=/; Max-Age=31536000; SameSite=Lax`);
	return out;
}

/** The phone's admin has these pages only (acrm/root/CRM.tsx: MobileAdmin); the desktop's others are not found there. */
const ON_PHONES = /^\/(|contacts|contacts\/\d+\/(show|notes\/\d+)|companies\/\d+\/show|tasks|settings|changelog|access-denied)\/?$/;
const DESKTOP_ONLY = /^\/(companies|companies\/(create|\d+)|deals(\/.*)?|sales(\/.*)?|profile)\/?$/;
/** Pages of one record: gone or never there, its list is shown and says so. */
const RECORD = /^\/(contacts|companies|deals|sales)\/([^/]+)(\/show)?\/?$/;
/** The page the original's desktop admin shows for an address with more after it than it knows (its routes end in a star). */
function pageOf(path: string): string {
	if (/^\/deals\/(?!ahead\/)[^/]+\/(?!show\/?$)[^/]/.test(path)) return '/deals';
	const record = /^(\/(contacts|companies|sales)\/\d+(\/show)?)\/(?!show\/?$)[^/]/.exec(path);
	// What follows a company's page is its tab.
	return record && !(record[2] === 'companies' && record[3]) ? record[1]! : path;
}
/** The same of the phone's: its page of a contact or company is all there is under it, a company's tabs too. */
const phonesPageOf = (path: string): string => /^(\/(?:contacts|companies)\/\d+\/show)\/[^/]/.exec(path)?.[1] ?? path;
const goTo = (location: string, cookie?: string) => new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) } });

/** The address asked for, for the boot script (document.tsui): where the window is not as wide as was thought, it goes there again. */
const meant = (request: Request) => `atomic_meant=${encodeURIComponent(new URL(request.url).pathname + new URL(request.url).search)}; Path=/; Max-Age=10; SameSite=Lax`;

/** Another page under the address asked for. The original answers every address with 200; with any other status the router
 * loads a document instead of swapping the page in place. */
const drawn = async (page: string, request: Request) => {
	const res = await serverFetch(new Request(new URL(isPiece(request) ? `/_markless/fragment${page}` : page, request.url), { headers: request.headers }));
	return new Response(res.body, { status: 200, headers: res.headers });
};

/** What the original's admins decide in the browser before they draw a page: who may see it, and whether it is there. */
async function whereTo(path: string, sale: { administrator: boolean }, request: Request, there?: Promise<boolean | undefined>): Promise<Response | undefined> {
	const phone = mobileRequest(request.headers);
	// canAccess.ts: the users' pages and the configuration are for administrators; a phone's settings are one's own.
	if (!phone && !sale.administrator && /^\/(sales|settings)(\/|$)/.test(path)) return goTo('/access-denied', meant(request));
	if (phone && /^\/contacts\/(create|\d+)\/?$/.test(path)) return drawn('/contacts', request);
	if (phone && DESKTOP_ONLY.test(path) && !ON_PHONES.test(path)) return drawn(path.startsWith('/companies') ? '/404?bare' : '/404', request);
	if (phone && /^\/tasks\/./.test(path)) return drawn('/tasks', request);
	const page = phone ? phonesPageOf(path) : pageOf(path);
	const found = await (page === path ? (there ?? recordThere(path)) : recordThere(page));
	if (found !== false) return page === path ? undefined : drawn(page, request);
	const list = RECORD.exec(page)![1];
	return goTo(`/${list}`, `atomic_notice=missing.${list}; Path=/; Max-Age=20; SameSite=Lax`);
}

/** Whether the record a page is about is there; undefined for a page of no record. */
async function recordThere(path: string): Promise<boolean | undefined> {
	const record = RECORD.exec(path);
	if (!record || record[2] === 'create') return undefined;
	const id = Number(record[2]);
	return Number.isInteger(id) && Math.abs(id) < 2 ** 31 && Boolean(await db().get(`select id from ${record[1]} where id = ?`, [id]));
}

async function gotrueSignUp(request: Request): Promise<Response> {
	try {
		const body = (await request.json()) as { email?: string; password?: string; data?: { first_name?: string; last_name?: string } };
		const { sale } = await signUp(db(), { email: body.email ?? '', password: body.password ?? '', first_name: body.data?.first_name, last_name: body.data?.last_name });
		return Response.json({ id: sale.user_id, email: sale.email });
	} catch (error) {
		const e = error as AuthError;
		return Response.json({ code: e.status ?? 500, error_code: e.code ?? 'unexpected_failure', msg: e.message }, { status: e.status ?? 500 });
	}
}
