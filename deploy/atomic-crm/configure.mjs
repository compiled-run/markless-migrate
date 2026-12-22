// Puts what the port needs as a Worker into the wrangler.json Nitro wrote: its D1 database and its settings.
//   node deploy/atomic-crm/configure.mjs <wrangler.json> <worker name> <D1 database name> <D1 database id>
// The guard's limits, rate limits, password gate and noindex are added after it, by deploy/spend-guard (`guard.ts prepare`).
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { WORKERS_COMPATIBILITY_DATE } from '../../src/convert/workers.ts';

const [, , file, name, database, id] = process.argv;
if (!file || !name || !database || !id) throw new Error('usage: configure.mjs <wrangler.json> <worker name> <D1 database name> <D1 database id>');
const config = JSON.parse(readFileSync(file, 'utf8'));
Object.assign(config, {
	name,
	compatibility_date: WORKERS_COMPATIBILITY_DATE,
	d1_databases: [{ binding: 'DB', database_name: database, database_id: id }],
	// Beside its database, which D1 put in Chicago (Server-Timing says where it answers from): a page asks it several times,
	// one after another, and the visitor only once.
	placement: { region: 'azure:northcentralus' },
	vars: {
		// No request of the app's leaves for another host: avatars and logos are not looked up.
		ATOMIC_BLOCK_OUTSIDE: '1',
		// Links in invitations: only the Worker's own address reaches it (server/http.ts).
		TRUST_HOST: '1',
		// server/password.ts
		PASSWORD_HASH: 'pbkdf2',
	},
});
// RATE: requests a minute one visitor may make, when the owner chose another figure than the guard's 120. `prepare` keeps a
// limit it finds under the guard's name; the one for all visitors together (1,200) stays the guard's.
if (process.env.RATE) {
	const limit = Number(process.env.RATE);
	if (!Number.isInteger(limit) || limit < 1 || limit > 1200) throw new Error(`RATE must be 1 to 1200, not ${process.env.RATE}`);
	config.ratelimits = [{ name: 'PORT_RATE_LIMIT', namespace_id: '947101', simple: { limit, period: 60 } }];
}
// Behind the gate, before the app: each answer says how long it took and what its calls to D1 did (Server-Timing).
if (config.main !== 'timing-entry.mjs') {
	const dir = dirname(file);
	copyFileSync(new URL('./timing.mjs', import.meta.url), join(dir, 'timing.mjs'));
	const app = JSON.stringify(`./${config.main.replace(/^\.\//, '')}`);
	writeFileSync(join(dir, 'timing-entry.mjs'), `import app from ${app};\nimport { timed } from './timing.mjs';\nexport * from ${app};\nexport default timed(app);\n`);
	config.main = 'timing-entry.mjs';
}
writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
