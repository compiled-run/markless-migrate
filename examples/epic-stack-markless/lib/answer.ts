import type { HttpContext } from '@markless/router';
import type { Loaded } from '../server/loaders.ts';

/** Sets the page answer's status, redirect and cookies from what its loader decided. Server only. */
export function answer(http: HttpContext, loaded: Loaded<unknown>) {
	for (const cookie of loaded.cookies) http.response.headers.append('set-cookie', cookie);
	if (loaded.status !== 200) http.response.status = loaded.status;
	if (loaded.redirect) http.response.headers.set('location', loaded.redirect);
}
