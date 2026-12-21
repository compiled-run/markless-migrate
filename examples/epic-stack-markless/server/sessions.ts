// The original's four cookies, same names, attributes and signing: en_session (sign-in), en_toast (one-time
// message), en_verification (a code being verified), and the unsigned en_theme and redirectTo.
import * as cookie from 'cookie';
import { createCookieSessionStorage, type Session } from './cookies.ts';

const secrets = () => (process.env.SESSION_SECRET ?? '').split(',');
const secure = () => process.env.NODE_ENV === 'production';

const auth = createCookieSessionStorage({
	name: 'en_session',
	sameSite: 'lax',
	path: '/',
	httpOnly: true,
	get secrets() {
		return secrets();
	},
	get secure() {
		return secure();
	},
});

export const authSessionStorage = {
	getSession: auth.getSession,
	destroySession: auth.destroySession,
	// As the original: the expiry lives in the session too, so every commit keeps it.
	async commitSession(session: Session, options?: { expires?: Date; maxAge?: number }) {
		if (options?.expires) session.set('expires', options.expires);
		if (options?.maxAge) session.set('expires', new Date(Date.now() + options.maxAge * 1000));
		const expires = session.has('expires') ? new Date(session.get('expires') as string) : undefined;
		return auth.commitSession(session, { ...options, expires });
	},
};

export const toastSessionStorage = createCookieSessionStorage({
	name: 'en_toast',
	sameSite: 'lax',
	path: '/',
	httpOnly: true,
	get secrets() {
		return secrets();
	},
	get secure() {
		return secure();
	},
});

export const verifySessionStorage = createCookieSessionStorage({
	name: 'en_verification',
	sameSite: 'lax',
	path: '/',
	httpOnly: true,
	maxAge: 60 * 10,
	get secrets() {
		return secrets();
	},
	get secure() {
		return secure();
	},
});

export type Theme = 'light' | 'dark';

export function getTheme(request: Request): Theme | null {
	const header = request.headers.get('cookie');
	const parsed = header ? cookie.parse(header)['en_theme'] : 'light';
	return parsed === 'light' || parsed === 'dark' ? parsed : null;
}

export function setTheme(theme: Theme | 'system') {
	return theme === 'system'
		? cookie.serialize('en_theme', '', { path: '/', maxAge: -1 })
		: cookie.serialize('en_theme', theme, { path: '/', maxAge: 31536000 });
}

export const destroyRedirectToHeader = cookie.serialize('redirectTo', '', { maxAge: -1 });

export function getRedirectCookieHeader(redirectTo?: string) {
	return redirectTo && redirectTo !== '/' ? cookie.serialize('redirectTo', redirectTo, { maxAge: 60 * 10 }) : null;
}

export function getRedirectCookieValue(request: Request) {
	const header = request.headers.get('cookie');
	return (header ? cookie.parse(header)['redirectTo'] : undefined) || null;
}
