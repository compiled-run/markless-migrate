// What every API route shares: the database, the signed-in sale, JSON answers and errors in the shapes the original's
// services answer (PostgREST `{code, message, details, hint}`, GoTrue `{code, msg}`, edge functions `{message}`).
import type { EndpointHttpContext } from '@markless/router';
import { currentSale, type Sale } from './auth.ts';
import { db, type Db } from './db.ts';

export { db };
export type { Db };

export const json = (body: unknown, init: ResponseInit = {}) => Response.json(body, init);

export function errorResponse(error: unknown): Response {
	const e = error as { status?: number; message?: string; code?: string; details?: Record<string, unknown> };
	const status = typeof e.status === 'number' ? e.status : 500;
	if (status >= 500) console.error(error);
	return json({ message: e.message ?? 'Internal Server Error', ...(e.code ? { code: e.code } : {}), ...(e.details ?? {}) }, { status });
}

/** The request's origin as the browser sees it (links in emails point back to it). */
export const originOf = (ctx: { url: URL; request: Request }) => process.env.PUBLIC_ORIGIN ?? ctx.url.origin;

export const isSecure = (ctx: { url: URL }) => ctx.url.protocol === 'https:';

/** Runs `work` for a signed-in, not disabled sale; 401 otherwise (PostgREST's answer to an expired JWT). */
export async function withSale(ctx: EndpointHttpContext<any>, work: (sale: Sale, db: Db) => Promise<Response>): Promise<Response> {
	try {
		const sale = await currentSale(db(), ctx.request.headers.get('cookie'));
		if (!sale) return json({ code: 'PGRST301', message: 'JWT expired', details: null, hint: null }, { status: 401 });
		return await work(sale, db());
	} catch (error) {
		return errorResponse(error);
	}
}

export async function bodyOf(request: Request): Promise<any> {
	const text = await request.text();
	return text ? JSON.parse(text) : {};
}
