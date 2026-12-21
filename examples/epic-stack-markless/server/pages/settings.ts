// The original's app/routes/settings/profile/* (index, password, password/create, change-email) and
// app/routes/resources/download-user-data.tsx.
import { ChangeEmailSchema, ChangePasswordSchema, CreatePasswordSchema, ProfileFormSchema } from '../../lib/schemas.ts';
import { checkIsCommonPassword, getPasswordHash, requireUserId, sessionKey, verifyUserPassword } from '../auth.ts';
import { prisma } from '../db.ts';
import { codeEmail, sendEmail } from '../email.ts';
import { parseForm, reply } from '../forms.ts';
import { data, getDomainUrl, redirect } from '../http.ts';
import type { Context } from '../loaders.ts';
import { authSessionStorage, verifySessionStorage } from '../sessions.ts';
import { redirectWithToast } from '../toast.ts';
import { newEmailAddressSessionKey, prepareVerification } from '../verify.ts';

const twoFAVerificationType = '2fa';

async function requireSettingsUser(request: Request) {
	const userId = await requireUserId(request);
	const user = await prisma.user.findUnique({ where: { id: userId }, select: { username: true } });
	if (!user) throw new Response('User not found', { status: 404 });
	return userId;
}

export async function profileSettingsLoader(context: Context) {
	const userId = await requireSettingsUser(context.request);
	const user = await prisma.user.findUniqueOrThrow({
		where: { id: userId },
		select: {
			id: true,
			name: true,
			username: true,
			email: true,
			image: { select: { objectKey: true } },
			_count: { select: { sessions: { where: { expirationDate: { gt: new Date() } } } } },
		},
	});
	const twoFactorVerification = await prisma.verification.findUnique({
		select: { id: true },
		where: { target_type: { type: twoFAVerificationType, target: userId } },
	});
	const password = await prisma.password.findUnique({ select: { userId: true }, where: { userId } });
	return { user, hasPassword: Boolean(password), isTwoFactorEnabled: Boolean(twoFactorVerification) };
}

export async function profileSettingsAction(request: Request) {
	const userId = await requireUserId(request);
	const formData = await request.formData();
	const intent = formData.get('intent');
	switch (intent) {
		case 'update-profile': {
			const submission = await parseForm(formData, ProfileFormSchema);
			if (!submission.success) return reply(submission.errors);
			const { username, name } = submission.value;
			const existing = await prisma.user.findUnique({ where: { username }, select: { id: true } });
			if (existing && existing.id !== userId) return reply({ username: ['A user already exists with this username'] });
			await prisma.user.update({ select: { username: true }, where: { id: userId }, data: { name, username } });
			return data({ result: { status: 'success', initialValue: Object.fromEntries(formData) } });
		}
		case 'sign-out-of-sessions': {
			const authSession = await authSessionStorage.getSession(request.headers.get('cookie'));
			const sessionId = authSession.get<string>(sessionKey);
			if (!sessionId) throw new Response('You must be authenticated to sign out of other sessions', { status: 400 });
			await prisma.session.deleteMany({ where: { userId, id: { not: sessionId } } });
			return data({ status: 'success' });
		}
		case 'delete-data': {
			await prisma.user.delete({ where: { id: userId } });
			return redirectWithToast('/', { type: 'success', title: 'Data Deleted', description: 'All of your data has been deleted' });
		}
		default:
			throw new Response(`Invalid intent "${intent}"`, { status: 400 });
	}
}

async function requirePassword(userId: string) {
	if (!(await prisma.password.findUnique({ select: { userId: true }, where: { userId } }))) {
		throw redirect('/settings/profile/password/create');
	}
}

async function requireNoPassword(userId: string) {
	if (await prisma.password.findUnique({ select: { userId: true }, where: { userId } })) {
		throw redirect('/settings/profile/password');
	}
}

export async function passwordLoader(context: Context) {
	const userId = await requireSettingsUser(context.request);
	await requirePassword(userId);
	return {};
}

export async function passwordAction(request: Request) {
	const userId = await requireUserId(request);
	await requirePassword(userId);
	const formData = await request.formData();
	const submission = await parseForm(formData, ChangePasswordSchema);
	if (!submission.success) return reply(submission.errors);
	const { currentPassword, newPassword } = submission.value;
	const errors: Record<string, string[]> = {};
	if (!(await verifyUserPassword({ id: userId }, currentPassword))) errors.currentPassword = ['Incorrect password.'];
	if (await checkIsCommonPassword(newPassword)) errors.newPassword = ['Password is too common'];
	if (Object.keys(errors).length) return reply(errors);
	await prisma.user.update({
		select: { username: true },
		where: { id: userId },
		data: { password: { update: { hash: await getPasswordHash(newPassword) } } },
	});
	return redirectWithToast('/settings/profile', { type: 'success', title: 'Password Changed', description: 'Your password has been changed.' }, { status: 302 });
}

export async function createPasswordLoader(context: Context) {
	const userId = await requireSettingsUser(context.request);
	await requireNoPassword(userId);
	return {};
}

export async function createPasswordAction(request: Request) {
	const userId = await requireUserId(request);
	await requireNoPassword(userId);
	const formData = await request.formData();
	const submission = await parseForm(formData, CreatePasswordSchema);
	if (!submission.success) return reply(submission.errors);
	if (await checkIsCommonPassword(submission.value.password)) return reply({ password: ['Password is too common'] });
	await prisma.user.update({
		select: { username: true },
		where: { id: userId },
		data: { password: { create: { hash: await getPasswordHash(submission.value.password) } } },
	});
	return redirect('/settings/profile', { status: 302 });
}

export async function changeEmailLoader(context: Context) {
	await requireSettingsUser(context.request);
	const userId = await requireUserId(context.request);
	const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
	if (!user) throw redirect(`/login?${new URLSearchParams({ redirectTo: context.url })}`);
	return { user };
}

export async function changeEmailAction(request: Request) {
	const userId = await requireUserId(request);
	const formData = await request.formData();
	const submission = await parseForm(formData, ChangeEmailSchema);
	if (!submission.success) return reply(submission.errors);
	if (await prisma.user.findUnique({ where: { email: submission.value.email } })) {
		return reply({ email: ['This email is already in use.'] });
	}
	const { otp, redirectTo, verifyUrl } = await prepareVerification({ period: 10 * 60, request, target: userId, type: 'change-email' });
	const response = await sendEmail({
		to: submission.value.email,
		subject: 'Epic Notes Email Change Verification',
		...codeEmail('Epic Notes Email Change', 'Or click the link:', otp, verifyUrl.toString()),
	});
	if (response.status !== 'success') return reply({ '': [response.error.message] }, 500);
	const verifySession = await verifySessionStorage.getSession();
	verifySession.set(newEmailAddressSessionKey, submission.value.email);
	return redirect(redirectTo.toString(), { headers: { 'set-cookie': await verifySessionStorage.commitSession(verifySession) } });
}

export async function downloadUserData(request: Request) {
	const userId = await requireUserId(request);
	const user = await prisma.user.findUniqueOrThrow({
		where: { id: userId },
		include: {
			image: { select: { id: true, createdAt: true, updatedAt: true, objectKey: true } },
			notes: { include: { images: { select: { id: true, createdAt: true, updatedAt: true, objectKey: true } } } },
			password: false,
			sessions: true,
			roles: true,
		},
	});
	const domain = getDomainUrl(request);
	const imageUrl = (objectKey: string) => `${domain}/resources/images?objectKey=${encodeURIComponent(objectKey)}`;
	return Response.json({
		user: {
			...user,
			image: user.image ? { ...user.image, url: imageUrl(user.image.objectKey) } : null,
			notes: user.notes.map((note) => ({ ...note, images: note.images.map((image) => ({ ...image, url: imageUrl(image.objectKey) })) })),
		},
	});
}
