// What replaces GoTrue: users with bcrypt password hashes (the seed's hashes are GoTrue's own, read as they are),
// sessions as an HttpOnly cookie holding a random token (its SHA-256 kept in `sessions`), invite and recovery tokens,
// the sign-up rule of the original's handle_new_user trigger, and the ban of a disabled sale at sign-in and on every
// request. Emails the original sends through GoTrue's mailer go to `sent_emails` (and the server log).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Db, Row } from './db.ts';
import { hashPassword, passwordMatches } from './password.ts';
import { shapeRow } from './rest.ts';
import { RESOURCES } from './resources.ts';

export const SESSION_COOKIE = 'atomic_session';
const SESSION_DAYS = 30;
const TOKEN_HOURS = 24;

export interface Sale {
	readonly id: number;
	readonly first_name: string;
	readonly last_name: string;
	readonly email: string;
	readonly administrator: boolean;
	readonly user_id: string;
	readonly avatar: { src?: string; title?: string } | null;
	readonly disabled: boolean;
	readonly secondary_emails?: string[];
}

export class AuthError extends Error {
	readonly status: number;
	readonly code?: string;
	constructor(status: number, message: string, code?: string) {
		super(message);
		this.status = status;
		if (code) this.code = code;
	}
}

const sha = (token: string) => createHash('sha256').update(token).digest('hex');
const now = () => new Date().toISOString();
const later = (ms: number) => new Date(Date.now() + ms).toISOString();

export async function saleOfUser(db: Db, userId: string): Promise<Sale | undefined> {
	const row = await db.get('select * from sales t where user_id = ?', [userId]);
	if (!row) return undefined;
	const sale = shapeRow(RESOURCES.sales!, row) as unknown as Sale;
	const emails = await db.all<{ email: string }>('select email from sale_emails where sale_id = ? order by position', [sale.id]);
	return { ...sale, secondary_emails: emails.map((e) => e.email) };
}

/** Whether any sale exists: the original's `init_state` view. */
export async function isInitialized(db: Db): Promise<boolean> {
	return Boolean(await db.get('select id from sales limit 1'));
}

async function newSession(db: Db, userId: string): Promise<string> {
	const token = randomBytes(32).toString('base64url');
	await db.run('insert into sessions (id, user_id, created_at, expires_at) values (?, ?, ?, ?)', [sha(token), userId, now(), later(SESSION_DAYS * 864e5)]);
	await db.run('update users set last_sign_in_at = ? where id = ?', [now(), userId]);
	return token;
}

/** The cookie that holds a session, or clears it. */
export function sessionCookie(token: string | null, secure: boolean): string {
	const attrs = ['Path=/', 'HttpOnly', 'SameSite=Lax', ...(secure ? ['Secure'] : [])];
	return token ? `${SESSION_COOKIE}=${token}; ${attrs.join('; ')}; Max-Age=${SESSION_DAYS * 86400}` : `${SESSION_COOKIE}=; ${attrs.join('; ')}; Max-Age=0`;
}

export function tokenFromCookie(header: string | null | undefined): string | undefined {
	for (const part of (header ?? '').split(';')) {
		const [name, ...value] = part.trim().split('=');
		if (name === SESSION_COOKIE) return value.join('=') || undefined;
	}
	return undefined;
}

/** The signed-in sale of a request's cookie; undefined when none, expired, or the sale is disabled (GoTrue's ban). */
export async function currentSale(db: Db, cookieHeader: string | null | undefined): Promise<Sale | undefined> {
	const token = tokenFromCookie(cookieHeader);
	if (!token) return undefined;
	const id = sha(token);
	// Asked for at once: every page and every read begins with this, and a database far away is one wait, not three.
	const [found, emails] = await Promise.all([
		db.get<Row & { session_expires_at: string }>('select t.*, s.expires_at as session_expires_at from sessions s join sales t on t.user_id = s.user_id where s.id = ?', [id]),
		db.all<{ email: string }>('select e.email from sessions s join sales t on t.user_id = s.user_id join sale_emails e on e.sale_id = t.id where s.id = ? order by e.position', [id]),
	]);
	if (!found) return undefined;
	const { session_expires_at, ...row } = found;
	if (new Date(session_expires_at) < new Date()) return undefined;
	const sale = shapeRow(RESOURCES.sales!, row) as unknown as Sale;
	return sale.disabled ? undefined : { ...sale, secondary_emails: emails.map((e) => e.email) };
}

export async function signIn(db: Db, email: string, password: string): Promise<{ token: string; sale: Sale }> {
	const user = await db.get<{ id: string; password_hash: string | null }>('select id, password_hash from users where email = ?', [email.trim().toLowerCase()]);
	if (!user?.password_hash || !(await passwordMatches(password, user.password_hash))) throw new AuthError(400, 'Invalid login credentials', 'invalid_credentials');
	const sale = await saleOfUser(db, user.id);
	if (!sale) throw new AuthError(400, 'Invalid login credentials', 'invalid_credentials');
	if (sale.disabled) throw new AuthError(400, 'User is banned', 'user_banned');
	return { token: await newSession(db, user.id), sale };
}

export async function signOut(db: Db, cookieHeader: string | null | undefined): Promise<void> {
	const token = tokenFromCookie(cookieHeader);
	if (token) await db.run('delete from sessions where id = ?', [sha(token)]);
}

async function createUser(db: Db, email: string, password: string | null, id = randomUUID()): Promise<string> {
	const address = email.trim().toLowerCase();
	if (await db.get('select id from users where email = ?', [address])) throw new AuthError(422, 'A user with this email address has already been registered', 'email_exists');
	if (password !== null && password.length < 6) throw new AuthError(422, 'Password should be at least 6 characters.', 'weak_password');
	await db.run('insert into users (id, email, password_hash, created_at) values (?, ?, ?, ?)', [id, address, password === null ? null : await hashPassword(password), now()]);
	return id;
}

/**
 * Sign-up: the original's handle_new_user trigger. The first user becomes the admin sale; once a sale exists,
 * sign-up is refused (an admin creates users instead).
 */
export async function signUp(db: Db, data: { email: string; password: string; first_name?: string; last_name?: string }): Promise<{ token: string; sale: Sale }> {
	const { token, userId } = await db.tx(async (tx) => {
		if (await isInitialized(tx)) throw new AuthError(500, 'Database error saving new user', 'unexpected_failure');
		const userId = await createUser(tx, data.email, data.password);
		await tx.run('insert into sales (first_name, last_name, email, user_id, administrator, disabled) values (?, ?, ?, ?, ?, ?)', [data.first_name || 'Pending', data.last_name || 'Pending', data.email.trim().toLowerCase(), userId, true, false]);
		return { token: await newSession(tx, userId), userId };
	});
	return { token, sale: (await saleOfUser(db, userId))! };
}

async function issueToken(db: Db, userId: string, kind: 'invite' | 'recovery'): Promise<string> {
	const token = randomBytes(24).toString('base64url');
	await db.run('insert into auth_tokens (id, user_id, kind, created_at, expires_at) values (?, ?, ?, ?, ?)', [sha(token), userId, kind, now(), later(TOKEN_HOURS * 36e5)]);
	return token;
}

async function sendEmail(db: Db, to: string, subject: string, body: string) {
	await db.run('insert into sent_emails (to_address, subject, body, created_at) values (?, ?, ?, ?)', [to, subject, body, now()]);
	console.log(`[mail] to ${to}: ${subject}\n${body}`);
}

/** The user an admin creates (the original's `users` edge function, POST): an invitation to set a password. */
export async function inviteUser(db: Db, origin: string, data: { email: string; password?: string; first_name: string; last_name: string; disabled?: boolean; administrator?: boolean }): Promise<Sale> {
	const user = await db.tx(async (tx) => {
		const email = data.email.trim().toLowerCase();
		const userId = await createUser(tx, email, data.password ? data.password : null);
		await tx.run('insert into sales (first_name, last_name, email, user_id, administrator, disabled) values (?, ?, ?, ?, ?, ?)', [data.first_name || 'Pending', data.last_name || 'Pending', email, userId, Boolean(data.administrator), Boolean(data.disabled)]);
		const token = await issueToken(tx, userId, 'invite');
		await sendEmail(tx, email, 'You have been invited', `You have been invited to create a user on ${origin}. Follow this link to accept the invite:\n${origin}/set-password?token=${token}&type=invite`);
		return userId;
	});
	return (await saleOfUser(db, user))!;
}

/** A recovery email for an address, whether or not a user has it (no answer tells which). */
export async function requestRecovery(db: Db, origin: string, email: string): Promise<void> {
	const user = await db.get<{ id: string }>('select id from users where email = ?', [email.trim().toLowerCase()]);
	if (!user) return;
	const token = await issueToken(db, user.id, 'recovery');
	await sendEmail(db, email.trim().toLowerCase(), 'Reset Your Password', `Follow this link to reset the password for your user:\n${origin}/set-password?token=${token}&type=recovery`);
}

/** Sets the password from an invite or recovery token and signs the user in. */
export async function setPassword(db: Db, token: string, password: string): Promise<{ token: string; sale: Sale }> {
	return db.tx(async (tx) => {
		const found = await tx.get<{ user_id: string; expires_at: string; used_at: string | null }>('select user_id, expires_at, used_at from auth_tokens where id = ?', [sha(token)]);
		if (!found || found.used_at || new Date(found.expires_at) < new Date()) throw new AuthError(403, 'Email link is invalid or has expired', 'otp_expired');
		if (password.length < 6) throw new AuthError(422, 'Password should be at least 6 characters.', 'weak_password');
		const sale = await saleOfUser(tx, found.user_id);
		if (!sale || sale.disabled) throw new AuthError(400, 'User is banned', 'user_banned');
		await tx.run('update users set password_hash = ? where id = ?', [await hashPassword(password), found.user_id]);
		await tx.run('update auth_tokens set used_at = ? where id = ?', [now(), sha(token)]);
		return { token: await newSession(tx, found.user_id), sale };
	});
}

/** The original's update_password edge function: a reset email to the signed-in user's own address. */
export async function sendPasswordReset(db: Db, origin: string, sale: Sale): Promise<void> {
	await requestRecovery(db, origin, sale.email);
}

/** Changing a sale's email changes its user's (the original's handle_update_user copied auth to sales). */
export async function setUserEmail(db: Db, userId: string, email: string): Promise<void> {
	const address = email.trim().toLowerCase();
	const other = await db.get<{ id: string }>('select id from users where email = ? and id <> ?', [address, userId]);
	if (other) throw new AuthError(422, 'A user with this email address has already been registered', 'email_exists');
	await db.run('update users set email = ? where id = ?', [address, userId]);
}

/** Ends every session of a user (a disabled sale's open sessions are refused anyway; this drops them). */
export async function endSessions(db: Db, userId: string): Promise<void> {
	await db.run('delete from sessions where user_id = ?', [userId]);
}
