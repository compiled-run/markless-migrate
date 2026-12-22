// For cloudflare-local.sh only, never deployed: puts an entry before the prepared Worker that counts each request's calls to
// D1 (a request with the header x-log-sql has its statements logged) and refuses the one past `limits.subrequests`, which Cloudflare does and local mode does not.
// With OPEN_RATES=1 the rate limits are lifted, for measuring and for suites that ask faster than a person does.
//   node measure-entry.mjs <wrangler.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const file = process.argv[2];
const config = JSON.parse(readFileSync(file, 'utf8'));
const limit = config.limits.subrequests;
writeFileSync(join(dirname(file), 'measure-entry.mjs'), `import { AsyncLocalStorage } from 'node:async_hooks';
import { env as bindings } from 'cloudflare:workers';
import app from './${config.main}';
export * from './${config.main}';
const calls = new AsyncLocalStorage();
const count = () => { const c = calls.getStore(); if (c && ++c.n > ${limit}) throw new Error('Too many subrequests by single Worker invocation (measure-entry: ' + c.n + ' calls to D1)'); };
const proto = Object.getPrototypeOf(bindings.DB);
const batch = proto.batch;
const spent = (results) => { const c = calls.getStore(); if (c) for (const r of results) { c.ms += r.meta?.duration ?? 0; c.rows += r.meta?.rows_read ?? 0; } };
proto.batch = async function (...args) { count(); const out = await batch.apply(this, args); spent(out); return out; };
const prepare = proto.prepare;
proto.prepare = function (sql) { const c = calls.getStore(); if (c && c.sql) c.sql.push(sql); return prepare.call(this, sql); };
const statement = Object.getPrototypeOf(bindings.DB.prepare('select 1'));
const all = statement.all;
statement.all = async function (...args) { count(); const out = await all.apply(this, args); spent([out]); return out; };
export default { ...app, fetch(request, env, ctx) {
	const c = { n: 0, ms: 0, rows: 0, sql: request.headers.has('x-log-sql') ? [] : null };
	return calls.run(c, async () => {
		const started = Date.now();
		const response = await app.fetch(request, env, ctx);
		const body = await response.arrayBuffer();
		const path = new URL(request.url).pathname;
		if (c.n) console.log('[d1] ' + c.n + ' calls ' + (Date.now() - started) + ' ms ' + response.status + ' ' + request.method + ' ' + path);
		if (c.sql) for (const sql of c.sql) console.log('[sql] ' + sql.replace(/\\s+/g, ' '));
		const out = new Response(response.status === 204 || response.status === 304 || (response.status >= 300 && response.status < 400) ? null : body, response);
		out.headers.set('x-d1-calls', String(c.n));
		out.headers.set('x-d1-ms', String(c.ms));
		out.headers.set('x-d1-rows', String(c.rows));
		return out;
	});
} };
`);
if (process.env.OPEN_RATES === '1') for (const rate of config.ratelimits) rate.simple.limit = 1_000_000;
config.main = 'measure-entry.mjs';
writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
