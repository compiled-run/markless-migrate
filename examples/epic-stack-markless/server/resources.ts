// The original's other GET resource routes.
import { authGithubCallback } from './github.ts';
import { healthcheck, me } from './misc-routes.ts';
import { downloadUserData } from './pages/settings.ts';

type Handler = (request: Request, params: Record<string, string>) => Promise<Response> | Response;
export const resources: Array<[string, Handler]> = [
	['/resources/download-user-data', downloadUserData],
	['/resources/healthcheck', healthcheck],
	['/me', me],
	['/auth/github', () => new Response(null, { status: 302, headers: { location: '/login' } })],
	['/auth/github/callback', authGithubCallback],
];
