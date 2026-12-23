import type { MiddlewareHttpContext } from '@markless/router';
import { getContentSecurityPolicy } from '@/lib/csp';

const securityPolicy = getContentSecurityPolicy();

/** The headers the original's next.config.ts sends with every answer, and the ones every /api/ answer adds. */
export default function headers({ request, response, url }: MiddlewareHttpContext) {
	response.headers.set('X-DNS-Prefetch-Control', 'on');
	response.headers.set('Content-Security-Policy', securityPolicy);
	if (process.env.FORCE_SSL)
		response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');

	if (!url.pathname.startsWith('/api/')) return;
	response.headers.set('Access-Control-Allow-Origin', '*');
	response.headers.set('Access-Control-Allow-Headers', '*');
	response.headers.set('Access-Control-Allow-Methods', 'GET, DELETE, POST, PUT, PATCH, OPTIONS');
	response.headers.set('Access-Control-Max-Age', process.env.CORS_MAX_AGE || '86400');
	response.headers.set('Cache-Control', 'no-cache');
	if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
}
