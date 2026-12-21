// The original's sign-up, verify, onboarding, forgot-password and reset-password routes (app/routes/_auth/*).
import { ForgotPasswordSchema, OnboardingSchema, ResetPasswordSchema, SignupSchema } from '../../lib/schemas.ts';
import { checkIsCommonPassword, requireAnonymous, resetUserPassword, sessionKey, signup } from '../auth.ts';
import { prisma } from '../db.ts';
import { codeEmail, sendEmail } from '../email.ts';
import { parseForm, reply } from '../forms.ts';
import { checkHoneypot } from '../honeypot.ts';
import { data, redirect, safeRedirect } from '../http.ts';
import type { Context } from '../loaders.ts';
import { authSessionStorage, verifySessionStorage } from '../sessions.ts';
import { redirectWithToast } from '../toast.ts';
import { onboardingEmailSessionKey, prepareVerification, resetPasswordUsernameSessionKey, validateRequest } from '../verify.ts';

export async function signupLoader(context: Context) {
	await requireAnonymous(context.request);
	return { redirectTo: new URL(context.url).searchParams.get('redirectTo') };
}

export async function signupAction(request: Request) {
	const formData = await request.formData();
	await checkHoneypot(formData);
	const submission = await parseForm(formData, SignupSchema);
	if (!submission.success) return reply(submission.errors);
	const { email } = submission.value;
	if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
		return reply({ email: ['A user already exists with this email'] });
	}
	const { verifyUrl, redirectTo, otp } = await prepareVerification({ period: 10 * 60, request, type: 'onboarding', target: email });
	const response = await sendEmail({
		to: email,
		subject: 'Welcome to Epic Notes!',
		...codeEmail('Welcome to Epic Notes!', 'Or click the link to get started:', otp, verifyUrl.toString()),
	});
	if (response.status === 'success') return redirect(redirectTo.toString());
	return reply({ '': [response.error.message] }, 500);
}

export async function verifyLoader(context: Context) {
	const params = new URL(context.url).searchParams;
	return {
		type: params.get('type'),
		code: params.get('code'),
		target: params.get('target'),
		redirectTo: params.get('redirectTo'),
	};
}

export async function verifyAction(request: Request) {
	const formData = await request.formData();
	await checkHoneypot(formData);
	return validateRequest(request, formData);
}

async function requireOnboardingEmail(request: Request) {
	await requireAnonymous(request);
	const verifySession = await verifySessionStorage.getSession(request.headers.get('cookie'));
	const email = verifySession.get(onboardingEmailSessionKey);
	if (typeof email !== 'string' || !email) throw redirect('/signup');
	return email;
}

export async function onboardingLoader(context: Context) {
	return { email: await requireOnboardingEmail(context.request), redirectTo: new URL(context.url).searchParams.get('redirectTo') };
}

export async function onboardingAction(request: Request) {
	const email = await requireOnboardingEmail(request);
	const formData = await request.formData();
	await checkHoneypot(formData);
	const submission = await parseForm(formData, OnboardingSchema, ['agreeToTermsOfServiceAndPrivacyPolicy', 'remember']);
	if (!submission.success) return reply(submission.errors);
	const value = submission.value;
	if (await prisma.user.findUnique({ where: { username: value.username }, select: { id: true } })) {
		return reply({ username: ['A user already exists with this username'] });
	}
	if (await checkIsCommonPassword(value.password)) return reply({ password: ['Password is too common'] });
	const session = await signup({ ...value, email });
	const authSession = await authSessionStorage.getSession(request.headers.get('cookie'));
	authSession.set(sessionKey, session.id);
	const verifySession = await verifySessionStorage.getSession();
	const headers = new Headers();
	headers.append('set-cookie', await authSessionStorage.commitSession(authSession, { expires: value.remember ? session.expirationDate : undefined }));
	headers.append('set-cookie', await verifySessionStorage.destroySession(verifySession));
	return redirectWithToast(safeRedirect(value.redirectTo), { title: 'Welcome', description: 'Thanks for signing up!' }, { headers });
}

// The original's forgot-password route has no loader: a signed-in user is shown the form too.
export async function forgotPasswordLoader(_context: Context) {
	return {};
}

export async function forgotPasswordAction(request: Request) {
	const formData = await request.formData();
	await checkHoneypot(formData);
	const submission = await parseForm(formData, ForgotPasswordSchema);
	if (!submission.success) return reply(submission.errors);
	const { usernameOrEmail } = submission.value;
	const user = await prisma.user.findFirst({
		where: { OR: [{ email: usernameOrEmail }, { username: usernameOrEmail }] },
		select: { email: true, username: true },
	});
	if (!user) return reply({ usernameOrEmail: ['No user exists with this username or email'] });
	const { verifyUrl, redirectTo, otp } = await prepareVerification({ period: 10 * 60, request, type: 'reset-password', target: usernameOrEmail });
	const response = await sendEmail({
		to: user.email,
		subject: 'Epic Notes Password Reset',
		...codeEmail('Epic Notes Password Reset', 'Or click the link:', otp, verifyUrl.toString()),
	});
	if (response.status === 'success') return redirect(redirectTo.toString());
	return reply({ '': [response.error.message] }, 500);
}

async function requireResetPasswordUsername(request: Request) {
	await requireAnonymous(request);
	const verifySession = await verifySessionStorage.getSession(request.headers.get('cookie'));
	const username = verifySession.get(resetPasswordUsernameSessionKey);
	if (typeof username !== 'string' || !username) throw redirect('/login');
	return username;
}

export async function resetPasswordLoader(context: Context) {
	return { resetPasswordUsername: await requireResetPasswordUsername(context.request) };
}

export async function resetPasswordAction(request: Request) {
	const username = await requireResetPasswordUsername(request);
	const formData = await request.formData();
	const submission = await parseForm(formData, ResetPasswordSchema);
	if (!submission.success) return reply(submission.errors);
	if (await checkIsCommonPassword(submission.value.password)) return reply({ password: ['Password is too common'] });
	await resetUserPassword({ username, password: submission.value.password });
	const verifySession = await verifySessionStorage.getSession();
	return redirect('/login', { headers: { 'set-cookie': await verifySessionStorage.destroySession(verifySession) } });
}

export { data };
