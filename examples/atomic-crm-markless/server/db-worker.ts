// The app's database where it runs as a Worker (vite.config.ts puts this file in the place of `#db`): D1, the binding `DB`. No state is kept
// between requests: the binding is all there is. One request's reads share a `D1Db`, which sends those made together as one call.
import { env } from 'cloudflare:workers';
import { useRequest } from 'nitro/context';
import { D1Db, type D1Binding } from './db-d1.ts';
import type { Db } from './db.ts';

const ofRequest = new WeakMap<object, Db>();

export function db(): Db {
	const { DB } = env as unknown as { DB?: D1Binding };
	if (!DB) throw new Error('no D1 binding named DB');
	let request: object | undefined;
	try {
		request = useRequest();
	} catch {
		// Outside a request.
	}
	if (!request) return new D1Db(DB);
	let found = ofRequest.get(request);
	if (!found) ofRequest.set(request, (found = new D1Db(DB)));
	return found;
}
