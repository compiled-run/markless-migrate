// The original's app/routes/me.tsx and resources/healthcheck.tsx.
import { logout, requireUserId } from './auth.ts';
import { prisma } from './db.ts';
import { redirect } from './http.ts';

export async function me(request: Request) {
	const userId = await requireUserId(request);
	const user = await prisma.user.findUnique({ where: { id: userId } });
	if (!user) {
		const requestUrl = new URL(request.url);
		const loginParams = new URLSearchParams([['redirectTo', `${requestUrl.pathname}${requestUrl.search}`]]);
		const redirectTo = `/login?${loginParams}`;
		await logout({ request, redirectTo });
		return redirect(redirectTo);
	}
	return redirect(`/users/${user.username}`);
}

// Said outright: the server's own Response loses the type a text has by itself once other headers are added.
const text = { 'content-type': 'text/plain;charset=UTF-8' };

export async function healthcheck(request: Request) {
	const host = request.headers.get('X-Forwarded-Host') ?? request.headers.get('host');
	try {
		await Promise.all([
			prisma.$queryRawUnsafe('SELECT 1'),
			fetch(`${new URL(request.url).protocol}${host}`, { method: 'HEAD', headers: { 'X-Healthcheck': 'true' } }).then((r) => {
				if (!r.ok) return Promise.reject(r);
			}),
		]);
		return new Response('OK', { headers: text });
	} catch (error) {
		console.log('healthcheck ❌', { error });
		return new Response('ERROR', { status: 500, headers: text });
	}
}
