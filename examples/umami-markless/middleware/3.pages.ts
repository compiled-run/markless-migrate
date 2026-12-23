import type { MiddlewareHttpContext } from '@markless/router';
import { ASKED_COOKIE } from '../server/cookies.ts';
import { shareRedirect } from '../server/share.ts';
import { signIn } from '../server/sign-in.ts';

const OPEN = /^\/(login|logout|sso|share|api|q|p|mcp|i18n|_[^/]*)(\/|$)|\.[a-z0-9]+$/i;
/** The redirects of the original's next.config.ts. */
const MOVED: readonly (readonly [RegExp, string])[] = [
	[/^\/settings$/, '/settings/preferences'],
	[/^\/admin$/, '/admin/users'],
	// Two addresses of the original that nothing links to and that show what these show
	[/^\/settings\/websites$/, '/websites'],
	[/^\/settings\/websites\/([^/]+)$/, '/websites/$1/settings'],
	[/^((?:\/teams\/[^/]+)?\/boards)\/create$/, '$1'],
	[/^\/teams\/([^/]+)$/, '/teams/$1/websites'],
	[/^\/teams\/([^/]+)\/settings$/, '/teams/$1/settings/preferences'],
	[/^\/teams\/[^/]+\/dashboard$/, '/dashboard'],
	[/^\/teams\/[^/]+\/dashboard\/edit$/, '/dashboard/edit'],
];

/** Every page but sign-in and share pages is for someone signed in; the rest go to /login, as the original sends them. */
export default async function pages({ request, url }: MiddlewareHttpContext) {
	const path = url.pathname.replace(/(.)\/$/, '$1');
	if (path.startsWith('/share/')) {
		const other = await shareRedirect(path);
		if (other)
			return new Response(null, {
				status: 307,
				headers: { location: other + url.search, 'cache-control': 'no-store' },
			});
	}
	if (process.env.DISABLE_LOGIN && /^\/login(\/|$)/.test(path))
		return new Response('<!doctype html><title>Umami</title>', { headers: { 'content-type': 'text/html' } });
	if (OPEN.test(path)) return;
	const to = (location: string, cookie?: string) =>
		new Response(null, {
			status: 307,
			headers: { location, 'cache-control': 'no-store', ...(cookie && { 'set-cookie': cookie }) },
		});
	for (const [from, target] of MOVED) if (from.test(path)) return to(path.replace(from, target) + url.search);
	const auth = await signIn(request);
	if (!auth)
		return to(
			'/login',
			`${ASKED_COOKIE}=${encodeURIComponent(path + url.search)}; Path=/; Max-Age=60; SameSite=Lax`,
		);
	if (path.startsWith('/admin/') && !auth.user.isAdmin) return to('/');
}
