// The original's other GET resource routes.
import { healthcheck, me } from './misc-routes.ts';
import { downloadUserData } from './pages/settings.ts';

type Handler = (request: Request, params: Record<string, string>) => Promise<Response> | Response;
export const resources: Array<[string, Handler]> = [
	['/resources/download-user-data', downloadUserData],
	['/resources/healthcheck', healthcheck],
	['/me', me],
];
