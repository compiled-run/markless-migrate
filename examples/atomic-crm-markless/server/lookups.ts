// The original's get_avatar_for_email() and get_domain_favicon() (supabase/schemas/02_functions.sql), which Postgres
// ran over HTTP inside the contact and company triggers. Same steps and the same answers when the network fails:
// with outside hosts blocked (ATOMIC_BLOCK_OUTSIDE=1, as checks run both sides) a contact's lookup answers `ERROR`
// (the original's exception handler) and a company's falls back to `https://favicon.show/<host>`.
import { createHash } from 'node:crypto';
import type { Db } from './db.ts';

const blocked = () => process.env.ATOMIC_BLOCK_OUTSIDE === '1';

async function status(url: string, timeoutMs: number): Promise<number> {
	if (blocked()) throw new Error(`outside host blocked: ${new URL(url).host}`);
	const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
	return res.status;
}

export async function domainFavicon(db: Db, domain: string | null): Promise<string | null> {
	if (domain === null) return null;
	if (await db.get('select id from favicons_excluded_domains where domain = ?', [domain])) return null;
	const host = /^(?:https?:\/\/)?(?:[^@/\n]+@)?(?:www\.)?([^:/?\n]+)/i.exec(domain)?.[1];
	if (!host) return null;
	const favicon = `https://${host}/favicon.ico`;
	try {
		if ((await status(favicon, 5000)) === 200) return favicon;
	} catch {
		// the original swallows any failure of this request
	}
	return `https://favicon.show/${host}`;
}

async function avatarForEmail(db: Db, email: string): Promise<string> {
	try {
		const hash = createHash('sha256').update(email).digest('hex');
		const gravatar = `https://www.gravatar.com/avatar/${hash}?d=404`;
		if ((await status(gravatar, 5000)) === 200) return gravatar;
		const domain = email.split('@')[1] ?? '';
		return (await domainFavicon(db, domain)) as string;
	} catch {
		return 'ERROR';
	}
}

/** The first answer for a contact's emails, in order, or null (no emails). */
export async function contactAvatar(db: Db, emails: readonly { email: string }[]): Promise<string | null> {
	for (const e of emails) {
		const found = await avatarForEmail(db, e.email);
		if (found !== null && found !== undefined) return found;
	}
	return null;
}

export const companyLogo = (db: Db, website: string | null) => domainFavicon(db, website);
