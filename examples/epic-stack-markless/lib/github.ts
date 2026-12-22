// The GitHub button's browser half: the original's router posts the form, then follows the sign-in's redirects
// (the callback, then onboarding or the page signed in to) as data requests and lands on the last page in place.
import { go, submitting } from './progress.ts';

export async function githubSignIn(form: HTMLFormElement) {
	const body = new URLSearchParams(new FormData(form) as unknown as Record<string, string>);
	let response = await submitting(fetch(form.getAttribute('action') ?? '/auth/github', { method: 'POST', body, headers: { accept: 'application/json' } }));
	let next = ((await response.json().catch(() => null)) as { redirect?: string } | null)?.redirect;
	for (let hops = 0; next?.startsWith('/auth/') && hops < 3; hops++) {
		// The callback starts a session, so it is sent as the write it is: the router then drops the pages it fetched signed out.
		response = await fetch(next, { method: 'POST', headers: { accept: 'application/json' } });
		next = ((await response.json().catch(() => null)) as { redirect?: string } | null)?.redirect;
	}
	if (next) await go(next);
	else location.reload();
}
