// The original's app/utils/auth.server.ts, for the sign-in kinds in scope (password; GitHub and passkeys are out).
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from './db.ts';
import { combineHeaders, redirect, safeRedirect } from './http.ts';
import { authSessionStorage } from './sessions.ts';

export const SESSION_EXPIRATION_TIME = 1000 * 60 * 60 * 24 * 30;
export const getSessionExpirationDate = () => new Date(Date.now() + SESSION_EXPIRATION_TIME);
export const sessionKey = 'sessionId';

export async function getUserId(request: Request) {
	const authSession = await authSessionStorage.getSession(request.headers.get('cookie'));
	const sessionId = authSession.get<string>(sessionKey);
	if (!sessionId) return null;
	const session = await prisma.session.findUnique({
		select: { userId: true },
		where: { id: sessionId, expirationDate: { gt: new Date() } },
	});
	if (!session?.userId) {
		throw redirect('/', { headers: { 'set-cookie': await authSessionStorage.destroySession(authSession) } });
	}
	return session.userId;
}

export async function requireUserId(request: Request, { redirectTo }: { redirectTo?: string | null } = {}) {
	const userId = await getUserId(request);
	if (!userId) {
		const requestUrl = new URL(request.url);
		const to = redirectTo === null ? null : (redirectTo ?? `${requestUrl.pathname}${requestUrl.search}`);
		const loginParams = to ? new URLSearchParams({ redirectTo: to }) : null;
		throw redirect(['/login', loginParams?.toString()].filter(Boolean).join('?'));
	}
	return userId;
}

export async function requireAnonymous(request: Request) {
	if (await getUserId(request)) throw redirect('/');
}

export async function login({ username, password }: { username: string; password: string }) {
	const user = await verifyUserPassword({ username }, password);
	if (!user) return null;
	return prisma.session.create({
		select: { id: true, expirationDate: true, userId: true },
		data: { expirationDate: getSessionExpirationDate(), userId: user.id },
	});
}

export async function resetUserPassword({ username, password }: { username: string; password: string }) {
	const hashedPassword = await getPasswordHash(password);
	return prisma.user.update({
		where: { username },
		data: { password: { update: { hash: hashedPassword } }, sessions: { deleteMany: {} } },
	});
}

export async function signup({ email, username, password, name }: { email: string; username: string; name: string | null; password: string }) {
	const hashedPassword = await getPasswordHash(password);
	return prisma.session.create({
		data: {
			expirationDate: getSessionExpirationDate(),
			user: {
				create: {
					email: email.toLowerCase(),
					username: username.toLowerCase(),
					name,
					roles: { connect: { name: 'user' } },
					password: { create: { hash: hashedPassword } },
				},
			},
		},
		select: { id: true, expirationDate: true },
	});
}

export async function logout({ request, redirectTo = '/' }: { request: Request; redirectTo?: string }, responseInit?: ResponseInit): Promise<never> {
	const authSession = await authSessionStorage.getSession(request.headers.get('cookie'));
	const sessionId = authSession.get<string>(sessionKey);
	if (sessionId) void prisma.session.deleteMany({ where: { id: sessionId } }).catch(() => {});
	throw redirect(safeRedirect(redirectTo), {
		...responseInit,
		headers: combineHeaders({ 'set-cookie': await authSessionStorage.destroySession(authSession) }, responseInit?.headers),
	});
}

export async function getPasswordHash(password: string) {
	return bcrypt.hash(password, 10);
}

export async function verifyUserPassword(where: { username: string } | { id: string }, password: string) {
	const userWithPassword = await prisma.user.findUnique({
		where,
		select: { id: true, password: { select: { hash: true } } },
	});
	if (!userWithPassword?.password) return null;
	if (!(await bcrypt.compare(password, userWithPassword.password.hash))) return null;
	return { id: userWithPassword.id };
}

export function getPasswordHashParts(password: string) {
	const hash = crypto.createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
	return [hash.slice(0, 5), hash.slice(5)] as const;
}

export async function checkIsCommonPassword(password: string) {
	const [prefix, suffix] = getPasswordHashParts(password);
	try {
		const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { signal: AbortSignal.timeout(1000) });
		if (!response.ok) return false;
		const text = await response.text();
		return text.split(/\r?\n/).some((line) => line.split(':')[0] === suffix);
	} catch (error) {
		if (error instanceof DOMException && error.name === 'TimeoutError') {
			console.warn('Password check timed out');
			return false;
		}
		console.warn('Unknown error during password check', error);
		return false;
	}
}

export async function requireUserWithPermission(request: Request, permission: string) {
	const userId = await requireUserId(request);
	const [action, entity, access] = permission.split(':') as [string, string, string | undefined];
	const user = await prisma.user.findFirst({
		select: { id: true },
		where: {
			id: userId,
			roles: { some: { permissions: { some: { action, entity, access: access ? { in: access.split(',') } : undefined } } } },
		},
	});
	if (!user) {
		throw new Response(
			JSON.stringify({
				error: 'Unauthorized',
				requiredPermission: { action, entity, access: access?.split(',') },
				message: `Unauthorized: required permissions: ${permission}`,
			}),
			{ status: 403, headers: { 'content-type': 'application/json; charset=utf-8' } },
		);
	}
	return user.id;
}
