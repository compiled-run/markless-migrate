import type { MiddlewareHttpContext } from '@markless/router';
import { serverFetch } from 'nitro';

// Other addresses the owner of an installation may give the script, the collector and the API, so that blockers do not
// know them by name: the rewrites of the original's next.config.ts. They are read when the server starts.
const { TRACKER_SCRIPT_NAME = '', COLLECT_API_ENDPOINT = '', API_URL = '' } = process.env;
const scripts = new Set(
	TRACKER_SCRIPT_NAME.split(',')
		.filter(Boolean)
		.map((name) => `/${name.trim().replace(/^\/+/, '')}`),
);
const apiBase = API_URL && !/^https?:\/\//i.test(API_URL) ? `/${API_URL.replace(/^\/+|\/+$/g, '')}` : '/api';

function targetOf(path: string): string | undefined {
	if (path === '/telemetry.js') return '/api/scripts/telemetry';
	if (path === '/script.js') return;
	if (scripts.has(path)) return '/script.js';
	if (COLLECT_API_ENDPOINT && path === COLLECT_API_ENDPOINT && path !== '/api/send') return '/api/send';
	if (apiBase !== '/' && apiBase !== '/api' && path.startsWith(`${apiBase}/`))
		return `/api${path.slice(apiBase.length)}`;
}

/** Answers those addresses with what stands at the usual one. */
export default function addresses({ request, url }: MiddlewareHttpContext) {
	const target = targetOf(url.pathname);
	if (target) return serverFetch(new Request(new URL(target + url.search, url), request));
}
