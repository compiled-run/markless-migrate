// The server half of lib/data.ts: what a page's first render reads, in-process, as the visitor whose request the page
// answers (nitro's request context). Imported only from inside `import.meta.env.SSR` branches.
import { useRequest } from 'nitro/context';
import { received } from '../lib/page-memory.ts';
import { currentSale } from './auth.ts';
import { db } from './db.ts';
import { activityLog } from './functions.ts';
import { withoutGone } from './gone.ts';
import { list as listRows } from './rest.ts';

async function sale() {
	const found = await currentSale(db(), useRequest().headers.get('cookie'));
	if (!found) throw Object.assign(new Error('JWT expired'), { status: 401 });
	return found;
}

export async function list(resource: string, query: string) {
	await sale();
	const page = resource === 'activity_log' ? await activityLog(db(), query, true) : withoutGone(resource, await listRows(db(), resource, query, { count: true }), cookies());
	return { data: page.rows, total: page.total };
}

export async function identity() {
	return (await currentSale(db(), useRequest().headers.get('cookie'))) ?? null;
}

export async function configuration() {
	const row = await db().get<{ config: string }>('select config from configuration where id = 1');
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
