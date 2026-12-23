// A page's reads. Each runs the original's own route handler for the visitor whose page is being drawn, so a page shows
// exactly what that visitor may ask the API for: the same checks, the same answer.
import { useRequest } from 'nitro/context';
import { SHARE_CONTEXT_HEADER, SHARE_TOKEN_HEADER } from '@/lib/constants';
import { getQueryString } from '@/lib/url';
import { readCookie, SESSION_COOKIE } from './cookies.ts';

type Handler = (request: Request, context: { params: Promise<any> }) => Response | Promise<Response>;

export class AskError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}

/** Asks one of the original's GET handlers as the visitor; `shareToken` asks as the holder of a share link instead. */
export async function ask<T = any>(
	handler: Handler,
	params: Record<string, string> = {},
	query: Record<string, unknown> = {},
	shareToken?: string,
): Promise<T> {
	const page = useRequest();
	const headers = new Headers({ accept: 'application/json' });
	const agent = page.headers.get('user-agent');
	if (agent) headers.set('user-agent', agent);
	if (shareToken) {
		headers.set(SHARE_TOKEN_HEADER, shareToken);
		headers.set(SHARE_CONTEXT_HEADER, '1');
	} else {
		const token = readCookie(SESSION_COOKIE, page);
		if (token) headers.set('authorization', `Bearer ${token}`);
	}
	const search = getQueryString(query);
	const request = new Request(`http://localhost/api/page${search ? `?${search}` : ''}`, { headers });
	const response = await handler(request, { params: Promise.resolve(params) });
	if (response.ok) return (await response.json()) as T;
	const body = await response.json().catch(() => undefined);
	throw new AskError(response.status, body?.error?.message ?? 'Something went wrong');
}

/** The same, with `undefined` where the visitor may not see it or it is not there. */
export async function askMaybe<T = any>(...args: Parameters<typeof ask>): Promise<T | undefined> {
	try {
		return await ask<T>(...args);
	} catch (error) {
		if (error instanceof AskError && error.status < 500) return undefined;
		throw error;
	}
}
