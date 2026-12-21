// Before every page and endpoint: GoTrue's own sign-up address (the original's e2e spec signs up through
// supabase-js against VITE_SUPABASE_URL, which points here), and the guard ra-core's <Admin requireAuth> keeps in the
// browser: a signed-out visitor on a page behind sign-in goes to /login, and to /sign-up while no user exists.
import type { MiddlewareHttpContext } from '@markless/router';
import { AuthError, currentSale, isInitialized, signUp } from '../server/auth.ts';
import { db } from '../server/db.ts';
import '../server/zone.ts';

const OPEN = /^\/(login|sign-up|sign-up\/confirm|forgot-password|set-password|auth-callback)\/?$/;
const NOT_PAGES = /^\/(api|assets|_markless|@|node_modules|favicons|logos|img)\b|\.[a-z0-9]+$/i;

export default async function request(http: MiddlewareHttpContext) {
	const { url, request } = http;
	const path = url.pathname;
	if (path === '/auth/v1/signup' && request.method === 'POST') return gotrueSignUp(request);
	if (request.method !== 'GET' || NOT_PAGES.test(path)) return;
	if (OPEN.test(path)) return;
	const sale = await currentSale(db(), request.headers.get('cookie'));
	if (sale) return;
	const to = (await isInitialized(db())) ? '/login' : '/sign-up';
	return new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store' } });
}

async function gotrueSignUp(request: Request): Promise<Response> {
	try {
		const body = (await request.json()) as { email?: string; password?: string; data?: { first_name?: string; last_name?: string } };
		const { sale } = await signUp(db(), { email: body.email ?? '', password: body.password ?? '', first_name: body.data?.first_name, last_name: body.data?.last_name });
		return Response.json({ id: sale.user_id, email: sale.email });
	} catch (error) {
		const e = error as AuthError;
		return Response.json({ code: e.status ?? 500, error_code: e.code ?? 'unexpected_failure', msg: e.message }, { status: e.status ?? 500 });
	}
}
