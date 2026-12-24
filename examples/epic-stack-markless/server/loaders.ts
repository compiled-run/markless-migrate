// Every page's data, by name. A page loads it through lib/load.ts: on the server directly, in the browser through
// /api/load/<name>. Each answer carries the root data (the header's user, the toast) and the page's own data; a
// loader throws a Response for a redirect or an error page, as the original's loaders do.
import { forgotPasswordLoader, onboardingLoader, resetPasswordLoader, signupLoader, verifyLoader } from './pages/auth.ts';
import { connectionsLoader, onboardingProviderLoader } from './github.ts';
import { loginLoader } from './pages/login.ts';
import { changeEmailLoader, createPasswordLoader, passwordLoader, profileSettingsLoader } from './pages/settings.ts';
import { noteEditLoader, noteLoader, noteNewLoader, notesLoader } from './pages/notes.ts';
import { profile, searchUsers } from './pages/users.ts';
import { rootData, type RootData } from './root.ts';

export type Context = {
	readonly request: Request;
	/** The page's own address (the request's, when the browser asks through /api/load). */
	readonly url: string;
	readonly params: Readonly<Record<string, string>>;
	/** Set-Cookie values the page answer carries (a toast shown once is cleared this way). */
	readonly cookies: string[];
	/** The page answer's status when the page still renders (a note that is not found inside its owner's list). */
	status: number;
};

const loaders = {
	root: async () => ({}),
	users: searchUsers,
	profile,
	login: loginLoader,
	onboardingProvider: onboardingProviderLoader,
	connections: connectionsLoader,
	settings: profileSettingsLoader,
	password: passwordLoader,
	createPassword: createPasswordLoader,
	changeEmail: changeEmailLoader,
	signup: signupLoader,
	verify: verifyLoader,
	onboarding: onboardingLoader,
	forgotPassword: forgotPasswordLoader,
	resetPassword: resetPasswordLoader,
	notes: notesLoader,
	note: noteLoader,
	noteNew: noteNewLoader,
	noteEdit: noteEditLoader,
} satisfies Record<string, (context: Context) => Promise<unknown>>;

export type LoaderName = keyof typeof loaders;
export type LoaderData<Name extends LoaderName> = Awaited<ReturnType<(typeof loaders)[Name]>>;

export type Loaded<T> = {
	readonly status: number;
	readonly params: Readonly<Record<string, string>>;
	readonly redirect: string | null;
	readonly cookies: readonly string[];
	readonly root: RootData;
	/** The page's data; null when its loader answered with a redirect or an error. */
	readonly data: T | null;
	/** The error page's message (the original's error boundary shows it), or null. */
	readonly error: string | null;
};

const emptyRoot = (url: string): RootData => ({
	user: null,
	requestInfo: { hints: { theme: 'light', timeZone: 'UTC' }, origin: '', path: new URL(url).pathname, userPrefs: { theme: null } },
	toast: null,
	honeyProps: { nameFieldName: 'name__confirm', validFromFieldName: 'from__confirm', encryptedValidFrom: '' },
});

async function settle(thrown: unknown, context: Context) {
	if (!(thrown instanceof Response)) throw thrown;
	for (const cookie of thrown.headers.getSetCookie()) context.cookies.push(cookie);
	const location = thrown.headers.get('location');
	if (location && thrown.status >= 300 && thrown.status < 400) return { status: thrown.status, redirect: location, error: null };
	const body = await thrown.text();
	let message = body;
	try {
		const parsed = JSON.parse(body) as { message?: string };
		if (parsed && typeof parsed.message === 'string') message = parsed.message;
	} catch {}
	return { status: thrown.status, redirect: null, error: message };
}

/**
 * A page's data. `url` is the page's own address, `asked` whatever asked for it: the page itself, /api/load, or the router, which asks
 * under an address of its own when a link is pressed. The loaders read the page's address off their request (where to come back to
 * after signing in), so theirs is made from it.
 */
export async function runLoader<Name extends LoaderName>(
	name: Name,
	asked: Request,
	url: string,
	params: Record<string, string>,
): Promise<Loaded<LoaderData<Name>>> {
	const request = new Request(url, { headers: asked.headers });
	const context: Context = { request, url, params, cookies: [], status: 200 };
	let root: RootData;
	try {
		root = await rootData(context);
	} catch (thrown) {
		const settled = await settle(thrown, context);
		return { ...settled, params, cookies: context.cookies, root: emptyRoot(url), data: null };
	}
	const rootCookies = context.cookies.length;
	const loader = (loaders as Record<string, (context: Context) => Promise<unknown>>)[name];
	if (!loader) return { status: 404, params, redirect: null, error: 'Not found', cookies: context.cookies, root, data: null };
	try {
		const data = (await loader(context)) as LoaderData<Name>;
		return { status: context.status, params, redirect: null, error: null, cookies: context.cookies, root, data };
	} catch (thrown) {
		const settled = await settle(thrown, context);
		// A redirect carries its own cookies alone, as the original's: clearing the toast here would lose it before a page shows it.
		const cookies = settled.redirect ? context.cookies.slice(rootCookies) : context.cookies;
		return { ...settled, params, cookies, root, data: null };
	}
}
