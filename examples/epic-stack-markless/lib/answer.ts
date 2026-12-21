import type { HttpResponse } from '@markless/router';
import type { Loaded } from '../server/loaders.ts';

/** Sets the page answer's status, redirect and cookies from what its loader decided. Server only. */
export function answer(response: HttpResponse, loaded: Loaded<unknown>) {
	for (const cookie of loaded.cookies) response.headers.append('set-cookie', cookie);
	if (loaded.status !== 200) response.status = loaded.status;
	if (loaded.redirect) response.headers.set('location', loaded.redirect);
}
