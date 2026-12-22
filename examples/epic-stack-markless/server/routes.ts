// The original's resource routes and form posts, at the original's own addresses. Markless pages answer GET; the
// middleware hands every other request it matches here. A form handler in the browser asks for JSON
// (`accept: application/json`), and then a redirect comes back as `{ redirect }` with its cookies, so the page can
// show errors in place or move on; without JavaScript the browser gets the redirect itself.
import { logout } from './auth.ts';
import { getDomainUrl, redirect } from './http.ts';
import { imagesRoute } from './images.ts';
import { robotsTxt, sitemapXml } from './seo.ts';
import { themeSwitch } from './theme.ts';
import { actions } from './actions.ts';
import { resources } from './resources.ts';

type Handler = (request: Request, params: Record<string, string>) => Promise<Response> | Response;

const getRoutes: Array<[string, Handler]> = [
	['/robots.txt', (request) => robotsTxt(getDomainUrl(request))],
	['/sitemap.xml', (request) => sitemapXml(getDomainUrl(request))],
	['/resources/images', (request) => imagesRoute(request)],
	['/logout', () => redirect('/')],
	...resources,
];

const postRoutes: Array<[string, Handler]> = [
	['/resources/theme-switch', (request) => themeSwitch(request)],
	['/logout', (request) => logout({ request })],
	...actions,
];

function match(pattern: string, pathname: string) {
	const want = pattern.split('/');
	const have = pathname.split('/');
	if (want.length !== have.length) return null;
	const params: Record<string, string> = {};
	for (let i = 0; i < want.length; i++) {
		if (want[i]!.startsWith(':')) params[want[i]!.slice(1)] = decodeURIComponent(have[i]!);
		else if (want[i] !== have[i]) return null;
	}
	return params;
}

export async function handleRoute(request: Request, url: URL): Promise<Response | undefined> {
	const routes = request.method === 'GET' || request.method === 'HEAD' ? getRoutes : request.method === 'POST' ? postRoutes : [];
	for (const [pattern, handler] of routes) {
		const params = match(pattern, url.pathname);
		if (!params) continue;
		let response: Response;
		try {
			response = await handler(request, params);
		} catch (thrown) {
			if (!(thrown instanceof Response)) throw thrown;
			response = thrown;
		}
		return asJson(request, response);
	}
	return undefined;
}

function asJson(request: Request, response: Response) {
	const location = response.headers.get('location');
	if (!request.headers.get('accept')?.includes('application/json') || !location || response.status < 300 || response.status >= 400) {
		return response;
	}
	// A step of the sign-in itself (the mocked GitHub's way back) is followed by the form's own request: it ends signed in, and the
	// router, which fetches linked pages again once a form's request has ended, does not keep one from before.
	if (location.startsWith('/auth/')) return response;
	const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
	for (const cookie of response.headers.getSetCookie()) headers.append('set-cookie', cookie);
	return new Response(JSON.stringify({ redirect: location }), { status: 200, headers });
}
