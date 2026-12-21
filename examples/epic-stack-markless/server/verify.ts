// The original's app/routes/_auth/verify.server.ts with the verification handlers it dispatches to (onboarding,
// reset-password, change-email; two-factor is out of scope, its branch answers like an invalid code).
import { generateTOTP, verifyTOTP } from '@epic-web/totp';
import { VerifySchema } from '../lib/schemas.ts';
import { requireUserId } from './auth.ts';
import { prisma } from './db.ts';
import { emailChangedNotice, sendEmail } from './email.ts';
import { parseForm, reply } from './forms.ts';
import { getDomainUrl, redirect } from './http.ts';
import { verifySessionStorage } from './sessions.ts';
import { redirectWithToast } from './toast.ts';

export const onboardingEmailSessionKey = 'onboardingEmail';
export const resetPasswordUsernameSessionKey = 'resetPasswordUsername';
export const newEmailAddressSessionKey = 'new-email-address';

export function getRedirectToUrl({ request, type, target, redirectTo }: { request: Request; type: string; target: string; redirectTo?: string }) {
	const url = new URL(`${getDomainUrl(request)}/verify`);
	url.searchParams.set('type', type);
	url.searchParams.set('target', target);
	if (redirectTo) url.searchParams.set('redirectTo', redirectTo);
	return url;
}

export async function prepareVerification({ period, request, type, target }: { period: number; request: Request; type: string; target: string }) {
	const verifyUrl = getRedirectToUrl({ request, type, target });
	const redirectTo = new URL(verifyUrl.toString());
	const { otp, ...config } = await generateTOTP({ algorithm: 'SHA-256', charSet: 'ABCDEFGHJKLMNPQRSTUVWXYZ123456789', period });
	const verificationData = { type, target, ...config, expiresAt: new Date(Date.now() + config.period * 1000) };
	await prisma.verification.upsert({
		where: { target_type: { target, type } },
		create: verificationData,
		update: verificationData,
	});
	verifyUrl.searchParams.set('code', otp);
	return { otp, redirectTo, verifyUrl };
}

export async function isCodeValid({ code, type, target }: { code: string; type: string; target: string }) {
	const verification = await prisma.verification.findUnique({
		where: { target_type: { target, type }, OR: [{ expiresAt: { gt: new Date() } }, { expiresAt: null }] },
		select: { algorithm: true, secret: true, period: true, charSet: true },
	});
	if (!verification) return false;
	return Boolean(await verifyTOTP({ otp: code, ...verification }));
}

export async function validateRequest(request: Request, body: FormData) {
	const submission = await parseForm(body, VerifySchema);
	if (!submission.success) return reply(submission.errors);
	const value = submission.value;
	if (!(await isCodeValid({ code: value.code, type: value.type, target: value.target }))) {
		return reply({ code: ['Invalid code'] });
	}
	const deleteVerification = () =>
		prisma.verification.delete({ where: { target_type: { type: value.type, target: value.target } } });
	switch (value.type) {
		case 'reset-password': {
			await deleteVerification();
			const user = await prisma.user.findFirst({
				where: { OR: [{ email: value.target }, { username: value.target }] },
				select: { email: true, username: true },
			});
			if (!user) return reply({ code: ['Invalid code'] });
			const verifySession = await verifySessionStorage.getSession();
			verifySession.set(resetPasswordUsernameSessionKey, user.username);
			return redirect('/reset-password', { headers: { 'set-cookie': await verifySessionStorage.commitSession(verifySession) } });
		}
		case 'onboarding': {
			await deleteVerification();
			const verifySession = await verifySessionStorage.getSession();
			verifySession.set(onboardingEmailSessionKey, value.target);
			return redirect('/onboarding', { headers: { 'set-cookie': await verifySessionStorage.commitSession(verifySession) } });
		}
		case 'change-email': {
			await deleteVerification();
			return handleChangeEmailVerification(request, value.target);
		}
		default:
			return reply({ code: ['Invalid code'] });
	}
}

async function handleChangeEmailVerification(request: Request, target: string) {
	await requireUserId(request);
	const verifySession = await verifySessionStorage.getSession(request.headers.get('cookie'));
	const newEmail = verifySession.get<string>(newEmailAddressSessionKey);
	if (!newEmail) {
		return reply({ '': ['You must submit the code on the same device that requested the email change.'] });
	}
	const preUpdateUser = await prisma.user.findFirstOrThrow({ select: { email: true }, where: { id: target } });
	const user = await prisma.user.update({
		where: { id: target },
		select: { id: true, email: true, username: true },
		data: { email: newEmail },
	});
	void sendEmail({ to: preUpdateUser.email, subject: 'Epic Stack email changed', ...emailChangedNotice(user.id) });
	return redirectWithToast(
		'/settings/profile',
		{ title: 'Email Changed', type: 'success', description: `Your email has been changed to ${user.email}` },
		{ headers: { 'set-cookie': await verifySessionStorage.destroySession(verifySession) } },
	);
}
