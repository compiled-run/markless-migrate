// A page's data: the page names its loader in an async computed through server/page-data.ts. Each answer carries the
// root data (the header's user, the toast) and the page's own data; a loader throws a Response for a redirect or an
// error page, as the original's loaders do.
import { rootData, type RootData } from './root.ts';

export type Context = {
	readonly request: Request;
	/** The page's own address. */
	readonly url: string;
	readonly params: Readonly<Record<string, string>>;
	/** Set-Cookie values the page answer carries (a toast shown once is cleared this way). */
	readonly cookies: string[];
	/** The page answer's status when the page still renders (a note that is not found inside its owner's list). */
	status: number;
};

export type Loader<T> = (context: Context) => Promise<T>;

/** The pages that show only the root data (the header's user, the toast). */
export const rootOnly: Loader<Record<string, never>> = async () => ({});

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

export async function runLoader<T>(
	loader: Loader<T>,
	request: Request,
	url: string,
	params: Record<string, string>,
): Promise<Loaded<T>> {
	const context: Context = { request, url, params, cookies: [], status: 200 };
	let root: RootData;
	try {
		root = await rootData(context);
	} catch (thrown) {
		const settled = await settle(thrown, context);
		return { ...settled, params, cookies: context.cookies, root: emptyRoot(url), data: null };
	}
	try {
		const data = await loader(context);
		return { status: context.status, params, redirect: null, error: null, cookies: context.cookies, root, data };
	} catch (thrown) {
		const settled = await settle(thrown, context);
		return { ...settled, params, cookies: context.cookies, root, data: null };
	}
}
