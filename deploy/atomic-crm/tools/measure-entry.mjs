// For cloudflare-local.sh only, never deployed: puts an entry before the prepared Worker that counts each request's calls to
// D1 and refuses the one past `limits.subrequests`, which Cloudflare does and local mode does not.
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
proto.batch = function (...args) { count(); return batch.apply(this, args); };
const statement = Object.getPrototypeOf(bindings.DB.prepare('select 1'));
const all = statement.all;
statement.all = function (...args) { count(); return all.apply(this, args); };
export default { ...app, fetch(request, env, ctx) {
	const c = { n: 0 };
	return calls.run(c, async () => {
		const started = Date.now();
		const response = await app.fetch(request, env, ctx);
		const body = await response.arrayBuffer();
		const path = new URL(request.url).pathname;
		if (c.n) console.log('[d1] ' + c.n + ' calls ' + (Date.now() - started) + ' ms ' + response.status + ' ' + request.method + ' ' + path);
		const out = new Response(response.status === 204 || response.status === 304 || (response.status >= 300 && response.status < 400) ? null : body, response);
		out.headers.set('x-d1-calls', String(c.n));
		return out;
	});
} };
`);
config.main = 'measure-entry.mjs';
writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
