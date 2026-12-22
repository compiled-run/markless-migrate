// Records whose deletion waits for its Undo (lib/deleted.ts): the browser names them in a cookie, `contacts.4.5~tags.2`,
// and its own reads are answered without them, the total less by those that would be there (ra-core's optimistic delete).
import { resourceOf, type ListResult } from './rest.ts';

const COOKIE = /(?:^|;\s*)atomic_gone=([a-z_]+(?:\.\d+)+(?:~[a-z_]+(?:\.\d+)+)*)(?:;|$)/;

export function withoutGone(resource: string, page: ListResult, cookies: string | null | undefined): ListResult {
	const found = COOKIE.exec(cookies ?? '')?.[1];
	if (!found) return page;
	const { table } = resourceOf(resource);
	const ids = new Set(found.split('~').map((part) => part.split('.')).filter(([name]) => name === table).flatMap(([, ...rest]) => rest.map(Number)));
	const rows = page.rows.filter((row) => !ids.has(row.id as number));
	return { rows, total: page.total - (page.rows.length - rows.length) };
}
