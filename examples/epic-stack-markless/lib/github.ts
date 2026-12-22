// The GitHub button's browser half: the original's router posts the form, then follows the sign-in's redirects
// (the callback, then onboarding or the page signed in to) as data requests and lands on the last page in place.
// The form's request goes through the callback by itself (server/routes.ts) and answers with where to go.
import { go, submitting } from './progress.ts';

export async function githubSignIn(form: HTMLFormElement) {
	const body = new URLSearchParams(new FormData(form) as unknown as Record<string, string>);
	const response = await submitting(fetch(form.getAttribute('action') ?? '/auth/github', { method: 'POST', body, headers: { accept: 'application/json' } }));
	const next = ((await response.json().catch(() => null)) as { redirect?: string } | null)?.redirect;
	if (next) await go(next);
	else location.reload();
}
