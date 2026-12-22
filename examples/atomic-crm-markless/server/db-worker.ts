// The app's database where it runs as a Worker (vite.config.ts puts this file in the place of `#db`): D1, the binding `DB`. No state is kept
// between requests: the binding is all there is.
import { env } from 'cloudflare:workers';
import { D1Db, type D1Binding } from './db-d1.ts';
import type { Db } from './db.ts';

export function db(): Db {
	const { DB } = env as unknown as { DB?: D1Binding };
	if (!DB) throw new Error('no D1 binding named DB');
	return new D1Db(DB);
}
