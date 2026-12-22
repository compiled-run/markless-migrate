// Records whose deletion waits for its Undo (lib/deleted.ts): the browser names them in a cookie, `contacts.4.5~tags.2`,
// and its own reads are answered without them.
import { resourceOf } from './rest.ts';

const COOKIE = /(?:^|;\s*)atomic_gone=([a-z_]+(?:\.\d+)+(?:~[a-z_]+(?:\.\d+)+)*)(?:;|$)/;

/** `search` with a filter that leaves out what the cookie names of this resource. */
export function withoutGone(resource: string, search: URLSearchParams | string, cookies: string | null | undefined): URLSearchParams {
	const query = new URLSearchParams(search);
	const found = COOKIE.exec(cookies ?? '')?.[1];
	if (!found) return query;
	const table = resourceOf(resource).table;
	const ids = found.split('~').map((part) => part.split('.')).filter(([name]) => name === table).flatMap(([, ...rest]) => rest);
	if (table && ids.length) query.append('id', `not.in.(${ids.join(',')})`);
	return query;
}
