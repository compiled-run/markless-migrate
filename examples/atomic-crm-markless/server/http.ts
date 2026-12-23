// What every API route shares: the database, the signed-in sale, JSON answers and errors in the shapes the original's
// services answer (PostgREST `{code, message, details, hint}`, GoTrue `{code, msg}`, edge functions `{message}`).
import type { EndpointHttpContext } from '@markless/router';
import { currentSale, type Sale } from './auth.ts';
import { db } from '#db';
import type { Db } from './db.ts';

export { db };
export type { Db };

export const json = (body: unknown, init: ResponseInit = {}) => Response.json(body, init);

export function errorResponse(error: unknown): Response {
	const e = error as { status?: number; message?: string; code?: string; details?: Record<string, unknown> };
	const status = typeof e.status === 'number' ? e.status : 500;
	if (status >= 500) console.error(error);
	return json({ message: e.message ?? 'Internal Server Error', ...(e.code ? { code: e.code } : {}), ...(e.details ?? {}) }, { status });
}

/**
 * The app's own address, for the links in emails: PUBLIC_ORIGIN (GoTrue's SITE_URL). The request's host is whatever the
 * sender wrote, and a reset link built on it could carry the token to someone else's site, so it only serves on this
 * machine, and where TRUST_HOST=1 says that only the app's own address reaches it (a Worker on workers.dev, which
 * Cloudflare finds by that very host); anywhere else the setting is required.
 */
export function originOf(ctx: { url: URL }): string {
	if (process.env.PUBLIC_ORIGIN) return process.env.PUBLIC_ORIGIN;
	if (process.env.TRUST_HOST === '1' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(ctx.url.hostname)) return ctx.url.origin;
	throw Object.assign(new Error('PUBLIC_ORIGIN is not set'), { status: 500 });
}

export const isSecure = (ctx: { url: URL }) => ctx.url.protocol === 'https:';

/** Runs `work` for a signed-in, not disabled sale; 401 otherwise (PostgREST's answer to an expired JWT). */
export async function withSale(ctx: EndpointHttpContext<any>, work: (sale: Sale, db: Db) => Promise<Response>): Promise<Response> {
	try {
		const sale = await currentSale(db(), ctx.request.headers.get('cookie'));
		if (!sale) return json({ code: 'PGRST301', message: 'JWT expired', details: null, hint: null }, { status: 401 });
		const answer = await work(sale, db());
		// Pages this browser keeps from before a write are not used after it (middleware/request.ts).
		if (ctx.request.method !== 'GET' && ctx.url.pathname !== '/api/rpc/global_search') answer.headers.append('set-cookie', `atomic_written=${Date.now()}; Path=/; Max-Age=60; SameSite=Lax`);
		return answer;
	} catch (error) {
		return errorResponse(error);
	}
}

export async function bodyOf(request: Request): Promise<any> {
	const text = await request.text();
	return text ? JSON.parse(text) : {};
}
