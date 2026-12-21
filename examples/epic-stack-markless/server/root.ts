// The original's root loader (app/root.tsx): who is signed in, their theme, the one-time toast and the honeypot.
import { getUserId, logout } from './auth.ts';
import { prisma } from './db.ts';
import { getHints } from './hints.ts';
import { honeypot } from './honeypot.ts';
import { getDomainUrl } from './http.ts';
import { getTheme } from './sessions.ts';
import { getToast } from './toast.ts';
import type { Context } from './loaders.ts';

export async function rootData(context: Context) {
	const { request } = context;
	const userId = await getUserId(request);
	const user = userId
		? await prisma.user.findUnique({
				select: {
					id: true,
					name: true,
					username: true,
					image: { select: { objectKey: true } },
					roles: { select: { name: true, permissions: { select: { entity: true, action: true, access: true } } } },
				},
				where: { id: userId },
			})
		: null;
	if (userId && !user) {
		console.info('something weird happened');
		await logout({ request, redirectTo: '/' });
	}
	const { toast, setCookie } = await getToast(request);
	if (setCookie) context.cookies.push(setCookie);
	const honeyProps = await honeypot.getInputProps();
	return {
		user,
		requestInfo: {
			hints: getHints(request),
			origin: getDomainUrl(request),
			path: new URL(context.url).pathname,
			userPrefs: { theme: getTheme(request) },
		},
		toast,
		honeyProps,
	};
}

export type RootData = Awaited<ReturnType<typeof rootData>>;
export type RootUser = NonNullable<RootData['user']>;
