// The original's app/routes/_auth/login.tsx and login.server.ts (password sign-in; passkeys and GitHub are out).
import { LoginFormSchema } from '../../lib/schemas.ts';
import { getUserId, login, requireAnonymous, sessionKey } from '../auth.ts';
import { prisma } from '../db.ts';
import { parseForm, reply } from '../forms.ts';
import { checkHoneypot } from '../honeypot.ts';
import { combineHeaders, redirect, safeRedirect } from '../http.ts';
import type { Context } from '../loaders.ts';
import { authSessionStorage, verifySessionStorage } from '../sessions.ts';
import { getDomainUrl } from '../http.ts';

export const twoFAVerificationType = '2fa';
const unverifiedSessionIdKey = 'unverified-session-id';
const rememberKey = 'remember';

export async function loginLoader(context: Context) {
	await requireAnonymous(context.request);
	return { redirectTo: new URL(context.url).searchParams.get('redirectTo') };
}

export async function loginAction(request: Request) {
	await requireAnonymous(request);
	const formData = await request.formData();
	await checkHoneypot(formData);
	const submission = await parseForm(formData, LoginFormSchema, ['remember']);
	if (!submission.success) return reply(submission.errors);
	const session = await login(submission.value);
	if (!session) return reply({ '': ['Invalid username or password'] });
	return handleNewSession({ request, session, remember: submission.value.remember ?? false, redirectTo: submission.value.redirectTo });
}

export function getRedirectToUrl({ request, type, target, redirectTo }: { request: Request; type: string; target: string; redirectTo?: string }) {
	const url = new URL(`${getDomainUrl(request)}/verify`);
	url.searchParams.set('type', type);
	url.searchParams.set('target', target);
	if (redirectTo) url.searchParams.set('redirectTo', redirectTo);
	return url;
}

export async function handleNewSession(
	{ request, session, redirectTo, remember }: { request: Request; session: { userId: string; id: string; expirationDate: Date }; redirectTo?: string; remember: boolean },
	responseInit?: ResponseInit,
) {
	const verification = await prisma.verification.findUnique({
		select: { id: true },
		where: { target_type: { target: session.userId, type: twoFAVerificationType } },
	});
	if (verification) {
		const verifySession = await verifySessionStorage.getSession();
		verifySession.set(unverifiedSessionIdKey, session.id);
		verifySession.set(rememberKey, remember);
		const redirectUrl = getRedirectToUrl({ request, type: twoFAVerificationType, target: session.userId, redirectTo });
		return redirect(`${redirectUrl.pathname}?${redirectUrl.searchParams}`, {
			...responseInit,
			headers: combineHeaders({ 'set-cookie': await verifySessionStorage.commitSession(verifySession) }, responseInit?.headers),
		});
	}
	const authSession = await authSessionStorage.getSession(request.headers.get('cookie'));
	authSession.set(sessionKey, session.id);
	return redirect(safeRedirect(redirectTo), {
		...responseInit,
		headers: combineHeaders(
			{ 'set-cookie': await authSessionStorage.commitSession(authSession, { expires: remember ? session.expirationDate : undefined }) },
			responseInit?.headers,
		),
	});
}

export { getUserId };
