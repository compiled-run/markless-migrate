// The server half of lib/data.ts: what a page's first render reads, in-process, as the visitor whose request the page
// answers (nitro's request context). Imported only from inside `import.meta.env.SSR` branches.
import { useRequest } from 'nitro/context';
import { received } from '../lib/page-memory.ts';
import { currentSale, type Sale } from './auth.ts';
import { db } from '#db';
import { activityLog } from './functions.ts';
import { withoutGone } from './gone.ts';
import { list as listRows } from './rest.ts';

/** The signed-in sale of a request, read once for all of the page's reads. Kept with the request: no other sees it. */
const sales = new WeakMap<Request, Promise<Sale | undefined>>();
export function saleOf(request: Request): Promise<Sale | undefined> {
	let found = sales.get(request);
	if (!found) sales.set(request, (found = currentSale(db(), request.headers.get('cookie'))));
	return found;
}

async function sale() {
	const found = await saleOf(useRequest() as Request);
	if (!found) throw Object.assign(new Error('JWT expired'), { status: 401 });
	return found;
}

async function read(resource: string, query: string) {
	await sale();
	const page = resource === 'activity_log' ? await activityLog(db(), query, true) : withoutGone(resource, await listRows(db(), resource, query, { count: true }), cookies());
	return { data: page.rows, total: page.total };
}

/** What a request has asked for, so that a page can ask ahead for what its parts will (lib/ahead.ts). Only where reads travel. */
const lists = new WeakMap<Request, Map<string, ReturnType<typeof read>>>();
export async function list(resource: string, query: string) {
	if (!db().together) return read(resource, query);
	const request = useRequest() as Request;
	let mine = lists.get(request);
	if (!mine) lists.set(request, (mine = new Map()));
	const key = `${resource}?${query}`;
	let found = mine.get(key);
	if (!found) mine.set(key, (found = read(resource, query)));
	const { data, total } = await found;
	return { data: data.map((row) => ({ ...row })), total };
}
export const travels = (): boolean => db().together === true;

export async function identity() {
	return (await saleOf(useRequest() as Request)) ?? null;
}

/** The configuration, read once a request too; each reader gets an object of its own. */
const configurations = new WeakMap<Request, Promise<{ config: string } | undefined>>();
export function configurationOf(request: Request) {
	let found = configurations.get(request);
	if (!found) configurations.set(request, (found = db().get<{ config: string }>('select config from configuration where id = 1')));
	return found;
}
export async function configuration() {
	const row = await configurationOf(useRequest() as Request);
	return row ? JSON.parse(row.config) : {};
}

/** Whether a request gets the original's mobile admin (hooks/use-mobile.ts: viewport under 768 px). The browser tells it
 * in the `atomic_mobile` cookie (document.tsrx's boot script); before it has, the user agent decides. */
export function mobileRequest(headers: Headers): boolean {
	const cookie = /(?:^|;\s*)atomic_mobile=([01])/.exec(headers.get('cookie') ?? '');
	if (cookie) return cookie[1] === '1';
	return /Mobi|Android/i.test(headers.get('user-agent') ?? '');
}
export const mobile = (): boolean => mobileRequest(useRequest().headers);

/** What the page being drawn again held in the browser (lib/page-memory.ts). */
export const kept = (key: string): unknown => received(cookies(), key);

export const cookies = (): string => useRequest().headers.get('cookie') ?? '';
