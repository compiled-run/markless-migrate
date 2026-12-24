// Every request first passes here, as through the original's Express server (server/index.ts) and its root:
// the mocks, the trailing-slash redirect, security headers, rate limits, the files under /img and /favicons, then
// the original's resource routes and form posts at their own addresses (server/routes.ts), then each page's head.
import type { MiddlewareHttpContext } from '@markless/router';
import { headFor } from '../server/head.ts';
import { rateLimit } from '../server/rate-limit.ts';
import { handleRoute } from '../server/routes.ts';
import { aheadOfToast } from '../server/toast.ts';

if (process.env.MOCKS === 'true') await import('../server/mocks.ts');

const securityHeaders: Record<string, string> = {
	'cross-origin-resource-policy': 'same-origin',
	'strict-transport-security': 'max-age=31536000;includeSubDomains',
	'x-content-type-options': 'nosniff',
	'x-dns-prefetch-control': 'off',
	'x-permitted-cross-domain-policies': 'none',
	'cross-origin-opener-policy': 'same-origin',
	'origin-agent-cluster': '?1',
	'x-download-options': 'noopen',
	'x-frame-options': 'SAMEORIGIN',
	'x-xss-protection': '0',
};

export default async function request(http: MiddlewareHttpContext) {
	const { request, url } = http;
	if (request.method === 'GET' && url.pathname.endsWith('/') && url.pathname.length > 1) {
		const safePath = url.pathname.slice(0, -1).replace(/\/+/g, '/');
		return new Response(null, { status: 302, headers: { location: safePath + url.search } });
	}
	for (const [name, value] of Object.entries(securityHeaders)) http.response.headers.set(name, value);
	if (process.env.ALLOW_INDEXING === 'false') http.response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	const client = request.headers.get('fly-client-ip') ?? request.headers.get('x-forwarded-for') ?? 'local';
	const limited = rateLimit(request, url.pathname, client);
	if (limited instanceof Response) return limited;
	for (const [name, value] of limited) http.response.headers.set(name, value);
	// Files in public/img and public/favicons are served before this runs; a request that reaches here is missing.
	if (/^\/(img|favicons)\//.test(url.pathname)) {
		return new Response('Not found', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
	}
	if (aheadOfToast(request)) http.response.headers.set('cache-control', 'no-store');
	const answered = await handleRoute(request, url);
	if (answered) {
		for (const [name, value] of http.response.headers) if (!answered.headers.has(name)) answered.headers.set(name, value);
		return answered;
	}
	if (request.method === 'GET' || request.method === 'HEAD') {
		(http.locals as { head?: unknown }).head = await headFor(request, url.pathname);
	}
}
