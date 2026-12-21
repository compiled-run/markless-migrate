// GitHub sign-in, as the original's app/utils/providers/github.server.ts, routes/_auth/auth.$provider/* and
// onboarding/$provider.tsx run it with remix-auth-github: arctic's GitHub client, the `github` state cookie, the mock
// short-cut when GITHUB_CLIENT_ID starts with MOCK_ (the code comes from the x-mock-code-github header), and the
// connection data cached for a minute (in memory: the original's cachified SQLite cache is not ported).
import { Cookie, SetCookie } from '@mjackson/headers';
import { createId as cuid } from '@paralleldrive/cuid2';
import { GitHub } from 'arctic';
import { z } from 'zod';
import { OnboardingProviderSchema } from '../lib/schemas.ts';
import { getSessionExpirationDate, getUserId, requireAnonymous, requireUserId, sessionKey } from './auth.ts';
import { prisma } from './db.ts';
import { parseForm, reply } from './forms.ts';
import { combineHeaders, data, redirect, safeRedirect } from './http.ts';
import type { Context } from './loaders.ts';
import { handleNewSession } from './pages/login.ts';
import { authSessionStorage, destroyRedirectToHeader, getRedirectCookieHeader, getRedirectCookieValue, verifySessionStorage } from './sessions.ts';
import { uploadProfileImage } from './storage.ts';
import { createToastHeaders, redirectWithToast } from './toast.ts';
import { onboardingEmailSessionKey } from './verify.ts';

export const MOCK_CODE_GITHUB = 'MOCK_CODE_GITHUB_KODY';
export const MOCK_CODE_GITHUB_HEADER = 'x-mock-code-github';
export const providerIdKey = 'providerId';
export const prefilledProfileKey = 'prefilledProfile';
const label = 'GitHub';
const shouldMock = () => process.env.GITHUB_CLIENT_ID?.startsWith('MOCK_') || process.env.NODE_ENV === 'test';
const destroyRedirectTo = { 'set-cookie': destroyRedirectToHeader };

const GitHubUserResponseSchema = z.object({ login: z.string(), id: z.number().or(z.string()), name: z.string().optional(), avatar_url: z.string().optional() });
const GitHubEmailsResponseSchema = z.array(z.object({ email: z.string(), verified: z.boolean(), primary: z.boolean(), visibility: z.string().nullable() }));

export const normalizeEmail = (s: string) => s.toLowerCase();
export const normalizeUsername = (s: string) => s.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();

function client() {
	if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET || !process.env.GITHUB_REDIRECT_URI) return null;
	return new GitHub(process.env.GITHUB_CLIENT_ID, process.env.GITHUB_CLIENT_SECRET, process.env.GITHUB_REDIRECT_URI);
}

function referrerRoute(request: Request) {
	const referrer = request.headers.get('referer') ?? request.headers.get('referrer') ?? '';
	const origin = new URL(request.url).origin;
	return referrer.startsWith(origin) ? referrer.slice(origin.length) : '/';
}

/** POST /auth/github: start the sign-in (in mock mode, straight to the callback with a code). */
export async function authGithubAction(request: Request) {
	const formData = await request.formData();
	const rawRedirectTo = formData.get('redirectTo');
	const redirectTo = typeof rawRedirectTo === 'string' ? rawRedirectTo : referrerRoute(request);
	const redirectToCookie = getRedirectCookieHeader(redirectTo);
	let response: Response;
	if (shouldMock()) {
		const state = cuid();
		const code = request.headers.get(MOCK_CODE_GITHUB_HEADER) || MOCK_CODE_GITHUB;
		const params = new URLSearchParams({ code, state });
		const cookie = new SetCookie({ name: 'github', value: params.toString(), path: '/', sameSite: 'Lax', httpOnly: true, maxAge: 60 * 10, secure: process.env.NODE_ENV === 'production' || undefined });
		response = redirect(`/auth/github/callback?${params}`, { headers: { 'Set-Cookie': cookie.toString() } });
	} else {
		const github = client();
		if (!github) throw new Response('GitHub sign-in is not configured', { status: 404 });
		const state = cuid();
		const cookie = new SetCookie({ name: 'github', value: new URLSearchParams({ state }).toString(), httpOnly: true, maxAge: 60 * 5, path: '/', sameSite: 'Lax' });
		response = redirect(github.createAuthorizationURL(state, []).toString(), { headers: { 'Set-Cookie': cookie.toString() } });
	}
	if (redirectToCookie) response.headers.append('set-cookie', redirectToCookie);
	return response;
}

async function authenticate(request: Request) {
	const url = new URL(request.url);
	const state = url.searchParams.get('state');
	const code = url.searchParams.get('code');
	if (!state || !code) throw new ReferenceError('Missing code or state in the URL');
	const params = new URLSearchParams(new Cookie(request.headers.get('cookie') ?? '').get('github') ?? '');
	if (params.get('state') !== state) throw new RangeError("State in URL doesn't match state in cookie.");
	const github = client();
	if (!github) throw new Error('GitHub sign-in is not configured');
	const tokens = await github.validateAuthorizationCode(code);
	const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${tokens.accessToken()}`, 'X-GitHub-Api-Version': '2022-11-28' };
	const user = GitHubUserResponseSchema.parse(await (await fetch('https://api.github.com/user', { headers })).json());
	const emails = GitHubEmailsResponseSchema.parse(await (await fetch('https://api.github.com/user/emails', { headers })).json());
	const email = emails.find((e) => e.primary && e.verified)?.email;
	if (!email) throw new Error('Verified primary email not found');
	return { id: user.id, email, name: user.name, username: user.login, imageUrl: user.avatar_url };
}

async function makeSession(request: Request, userId: string, responseInit?: ResponseInit) {
	const session = await prisma.session.create({
		select: { id: true, expirationDate: true, userId: true },
		data: { expirationDate: getSessionExpirationDate(), userId },
	});
	return handleNewSession(
		{ request, session, redirectTo: '/', remember: true },
		{ headers: combineHeaders(responseInit?.headers, destroyRedirectTo) },
	);
}

/** GET /auth/github/callback */
export async function authGithubCallback(request: Request) {
	const redirectTo = getRedirectCookieValue(request);
	let profile: Awaited<ReturnType<typeof authenticate>>;
	try {
		profile = await authenticate(request);
	} catch (error) {
		console.error(error);
		throw await redirectWithToast('/login', { title: 'Auth Failed', description: `There was an error authenticating with ${label}.`, type: 'error' }, { headers: destroyRedirectTo });
	}
	const providerName = 'github';
	const existingConnection = await prisma.connection.findUnique({
		select: { userId: true },
		where: { providerName_providerId: { providerName, providerId: String(profile.id) } },
	});
	const userId = await getUserId(request);
	if (existingConnection && userId) {
		const description =
			existingConnection.userId === userId
				? `Your "${profile.username}" ${label} account is already connected.`
				: `The "${profile.username}" ${label} account is already connected to another account.`;
		return redirectWithToast('/settings/profile/connections', { title: 'Already Connected', description }, { headers: destroyRedirectTo });
	}
	if (userId) {
		await prisma.connection.create({ data: { providerName, providerId: String(profile.id), userId } });
		return redirectWithToast(
			'/settings/profile/connections',
			{ title: 'Connected', type: 'success', description: `Your "${profile.username}" ${label} account has been connected.` },
			{ headers: destroyRedirectTo },
		);
	}
	if (existingConnection) return makeSession(request, existingConnection.userId);
	const user = await prisma.user.findUnique({ select: { id: true }, where: { email: profile.email.toLowerCase() } });
	if (user) {
		await prisma.connection.create({ data: { providerName, providerId: String(profile.id), userId: user.id } });
		return makeSession(request, user.id, {
			headers: await createToastHeaders({ title: 'Connected', description: `Your "${profile.username}" ${label} account has been connected.` }),
		});
	}
	const verifySession = await verifySessionStorage.getSession();
	verifySession.set(onboardingEmailSessionKey, profile.email);
	verifySession.set(prefilledProfileKey, {
		...profile,
		email: normalizeEmail(profile.email),
		username: typeof profile.username === 'string' ? normalizeUsername(profile.username) : undefined,
	});
	verifySession.set(providerIdKey, profile.id);
	const onboardingRedirect = [`/onboarding/${providerName}`, redirectTo ? new URLSearchParams({ redirectTo }) : null].filter(Boolean).join('?');
	return redirect(onboardingRedirect, {
		headers: combineHeaders({ 'set-cookie': await verifySessionStorage.commitSession(verifySession) }, destroyRedirectTo),
	});
}

async function requireProviderData(request: Request, provider: string) {
	await requireAnonymous(request);
	const verifySession = await verifySessionStorage.getSession(request.headers.get('cookie'));
	const email = verifySession.get(onboardingEmailSessionKey);
	const providerId = verifySession.get(providerIdKey);
	if (typeof email !== 'string' || provider !== 'github' || (typeof providerId !== 'string' && typeof providerId !== 'number')) {
		throw redirect('/signup');
	}
	return { email, providerId, providerName: provider, verifySession };
}

export async function onboardingProviderLoader(context: Context) {
	const { email, verifySession } = await requireProviderData(context.request, context.params.provider ?? '');
	const prefilled = verifySession.get<Record<string, unknown>>(prefilledProfileKey) ?? {};
	return {
		email,
		imageUrl: typeof prefilled.imageUrl === 'string' ? prefilled.imageUrl : null,
		username: typeof prefilled.username === 'string' ? prefilled.username : '',
		name: typeof prefilled.name === 'string' ? prefilled.name : '',
		redirectTo: new URL(context.url).searchParams.get('redirectTo'),
	};
}

async function downloadFile(url: string): Promise<File> {
	const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10_000) });
	if (!response.ok) throw new Error(`Failed to fetch image with status ${response.status}`);
	const contentType = response.headers.get('content-type') ?? '';
	if (!/^image\/(jpeg|jpg|png|gif|webp|avif)(?:$|\s*;)/i.test(contentType)) throw new Error(`Unsupported image content-type: ${contentType || 'missing'}`);
	return new File([await response.arrayBuffer()], 'downloaded-file', { type: contentType.split(';')[0]!.trim() });
}

/** POST /onboarding/github */
export async function onboardingProviderAction(request: Request, params: Record<string, string>) {
	const { email, providerId, providerName, verifySession } = await requireProviderData(request, params.provider ?? '');
	const formData = await request.formData();
	const submission = await parseForm(formData, OnboardingProviderSchema, ['agreeToTermsOfServiceAndPrivacyPolicy', 'remember']);
	if (!submission.success) return reply(submission.errors);
	const value = submission.value;
	if (await prisma.user.findUnique({ where: { username: value.username }, select: { id: true } })) {
		return reply({ username: ['A user already exists with this username'] });
	}
	const prefilled = verifySession.get<Record<string, unknown>>(prefilledProfileKey) ?? {};
	const user = await prisma.user.create({
		data: {
			email: email.toLowerCase(),
			username: value.username.toLowerCase(),
			name: value.name,
			roles: { connect: { name: 'user' } },
			connections: { create: { providerId: String(providerId), providerName } },
		},
		select: { id: true },
	});
	if (typeof prefilled.imageUrl === 'string') {
		const imageFile = await downloadFile(prefilled.imageUrl);
		await prisma.user.update({ where: { id: user.id }, data: { image: { create: { objectKey: await uploadProfileImage(user.id, imageFile) } } } });
	}
	const session = await prisma.session.create({ data: { expirationDate: getSessionExpirationDate(), userId: user.id }, select: { id: true, expirationDate: true } });
	const authSession = await authSessionStorage.getSession(request.headers.get('cookie'));
	authSession.set(sessionKey, session.id);
	const headers = new Headers();
	headers.append('set-cookie', await authSessionStorage.commitSession(authSession, { expires: value.remember ? session.expirationDate : undefined }));
	headers.append('set-cookie', await verifySessionStorage.destroySession(verifySession));
	return redirectWithToast(safeRedirect(value.redirectTo), { title: 'Welcome', description: 'Thanks for signing up!' }, { headers });
}

const connectionCache = new Map<string, { value: { displayName: string; link: string | null }; fresh: number }>();

async function resolveConnectionData(providerId: string) {
	const cached = connectionCache.get(providerId);
	if (cached && cached.fresh > Date.now()) return cached.value;
	const response = await fetch(`https://api.github.com/user/${providerId}`, { headers: { Authorization: `token ${process.env.GITHUB_TOKEN}` } });
	const parsed = z.object({ login: z.string() }).safeParse(await response.json().catch(() => null));
	const value = { displayName: parsed.success ? parsed.data.login : 'Unknown', link: parsed.success ? `https://github.com/${parsed.data.login}` : null };
	if (parsed.success) connectionCache.set(providerId, { value, fresh: Date.now() + 60_000 });
	return value;
}

async function userCanDeleteConnections(userId: string) {
	const user = await prisma.user.findUnique({ select: { password: { select: { userId: true } }, _count: { select: { connections: true } } }, where: { id: userId } });
	if (user?.password) return true;
	return Boolean(user?._count.connections && user._count.connections > 1);
}

export async function connectionsLoader(context: Context) {
	const userId = await requireUserId(context.request);
	const raw = await prisma.connection.findMany({ select: { id: true, providerName: true, providerId: true, createdAt: true }, where: { userId } });
	const connections = [];
	for (const connection of raw) {
		if (connection.providerName !== 'github') continue;
		connections.push({ ...(await resolveConnectionData(connection.providerId)), providerName: 'github', id: connection.id, createdAtFormatted: connection.createdAt.toLocaleString() });
	}
	return { connections, canDeleteConnections: await userCanDeleteConnections(userId) };
}

export async function connectionsAction(request: Request) {
	const userId = await requireUserId(request);
	const formData = await request.formData();
	if (formData.get('intent') !== 'delete-connection') throw new Response('Invalid intent', { status: 400 });
	if (!(await userCanDeleteConnections(userId))) throw new Response('You cannot delete your last connection unless you have a password.', { status: 400 });
	const connectionId = formData.get('connectionId');
	if (typeof connectionId !== 'string') throw new Response('Invalid connectionId', { status: 400 });
	await prisma.connection.delete({ where: { id: connectionId, userId } });
	return data({ status: 'success' }, { headers: await createToastHeaders({ title: 'Deleted', description: 'Your connection has been deleted.' }) });
}
