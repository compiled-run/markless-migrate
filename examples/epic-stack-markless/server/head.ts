// Each page's <title> and description, as the original's route `meta` functions give them (the deepest route
// that has one wins; the root's otherwise), and the theme the <html> element starts with.
import { prisma } from './db.ts';
import { getHints, hintsUtils } from './hints.ts';
import { getTheme } from './sessions.ts';

export type Head = {
	readonly title: string;
	readonly description?: string;
	readonly theme: 'light' | 'dark';
	readonly hintsScript: string;
	readonly allowIndexing: boolean;
};

const rootMeta = { title: 'Epic Notes', description: "Your own captain's log" };

const fixed: Record<string, { title: string; description?: string }> = {
	'/': { title: 'Epic Notes' },
	'/login': { title: 'Login to Epic Notes' },
	'/signup': { title: 'Sign Up | Epic Notes' },
	'/onboarding': { title: 'Setup Epic Notes Account' },
	'/onboarding/github': { title: 'Setup Epic Notes Account' },
	'/reset-password': { title: 'Reset Password | Epic Notes' },
	'/forgot-password': { title: 'Password Recovery for Epic Notes' },
};

async function meta(pathname: string): Promise<{ title: string; description?: string }> {
	if (fixed[pathname]) return fixed[pathname];
	const parts = pathname.split('/').filter(Boolean).map((part) => decodeURIComponent(part));
	if (parts[0] !== 'users' || parts.length < 2) return rootMeta;
	const username = parts[1]!;
	if (parts.length === 2) {
		const user = await prisma.user.findFirst({ select: { name: true }, where: { username } });
		const displayName = user?.name ?? username;
		return { title: `${displayName} | Epic Notes`, description: `Profile of ${displayName} on Epic Notes` };
	}
	if (parts[2] !== 'notes') return rootMeta;
	// The original's notes meta looks for a route id its route files no longer have, so it always names the
	// username and counts 0 notes.
	if (parts.length === 3) {
		return { title: `${username}'s Notes | Epic Notes`, description: `Checkout ${username}'s 0 notes on Epic Notes` };
	}
	if (parts.length === 4 && parts[3] !== 'new') {
		const note = await prisma.note.findUnique({ select: { title: true, content: true }, where: { id: parts[3] } });
		const summary = note && note.content.length > 100 ? `${note.content.slice(0, 97)}...` : 'No content';
		return { title: `${note?.title ?? 'Note'} | ${username}'s Notes | Epic Notes`, description: summary };
	}
	return rootMeta;
}

export async function headFor(request: Request, pathname: string): Promise<Head> {
	return {
		...(await meta(pathname)),
		theme: getTheme(request) ?? getHints(request).theme,
		hintsScript: hintsUtils.getClientHintCheckScript(),
		allowIndexing: process.env.ALLOW_INDEXING !== 'false',
	};
}
