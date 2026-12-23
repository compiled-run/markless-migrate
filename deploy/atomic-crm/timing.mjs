// The preview's Server-Timing (configure.mjs puts it behind the password gate, so only who has the password sees it): how
// long an answer took until its first byte, its calls to D1, how many of them waited for one before, how long they took
// together and inside D1, and where the Worker and the database stand. A page sent in pieces goes on after its headers.
import { AsyncLocalStorage } from 'node:async_hooks';
import { env as bindings } from 'cloudflare:workers';

const asked = new AsyncLocalStorage();
let patched = false;

function watch() {
	if (patched || !bindings.DB) return;
	patched = true;
	const follow = (of, name) => {
		const own = of[name];
		of[name] = async function (...args) {
			const log = asked.getStore();
			const from = Date.now();
			const out = await own.apply(this, args);
			if (log) {
				log.calls.push([from, Date.now()]);
				for (const one of [out].flat()) {
					log.inside += one?.meta?.duration ?? 0;
					log.where = [one?.meta?.served_by_region, one?.meta?.served_by_colo, one?.meta?.served_by_primary === false ? 'replica' : 'primary'].filter(Boolean).join('.');
				}
			}
			return out;
		};
	};
	follow(Object.getPrototypeOf(bindings.DB), 'batch');
	follow(Object.getPrototypeOf(bindings.DB.prepare('select 1')), 'all');
}

/** How many of the calls had to wait for one before them, and the time in which any was open. */
function trips(calls) {
	let [count, until, open] = [0, -1, 0];
	for (const [from, to] of [...calls].sort((a, b) => a[0] - b[0])) {
		if (from >= until) count++;
		open += Math.max(0, to - Math.max(from, until));
		until = Math.max(until, to);
	}
	return { count, open };
}

export const timed = (app) => ({
	...app,
	fetch(request, env, ctx) {
		watch();
		const log = { calls: [], inside: 0, where: '' };
		const started = Date.now();
		return asked.run(log, async () => {
			const response = await app.fetch(request, env, ctx);
			if (response.status === 101) return response;
			const { count, open } = trips(log.calls);
			const out = new Response(response.body, response);
			out.headers.append('server-timing', `worker;dur=${Date.now() - started}, d1;dur=${open};desc="${log.calls.length} calls, ${count} trips", d1in;dur=${log.inside.toFixed(1)}, at;desc="${log.where || 'none'}"`);
			return out;
		});
	},
});
