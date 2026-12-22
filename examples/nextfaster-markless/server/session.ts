import bcrypt from 'bcryptjs';
import { jwtVerify, SignJWT } from 'jose';
import { useRequest } from 'nitro/context';
import { cookie, readCookie } from './cookies.ts';
import { database } from './db.ts';

const DAY = 24 * 60 * 60;

function key(): Uint8Array {
	const secret = process.env.AUTH_SECRET;
	// The original signs with an empty key when this is missing; here nobody can sign in until it is set.
	if (!secret) throw new Error('AUTH_SECRET is not set');
	return new TextEncoder().encode(secret);
}

/** The original's session cookie: a signed token with the user's id, good for a day. */
export async function sessionCookie(userId: number): Promise<string> {
	const token = await new SignJWT({
		user: { id: userId },
		expires: new Date(Date.now() + DAY * 1000).toISOString(),
	})
		.setProtectedHeader({ alg: 'HS256' })
		.setIssuedAt()
		.setExpirationTime('1 day from now')
		.sign(key());
	return cookie('session', token, { maxAge: DAY, sameSite: 'Lax' });
}

/** The name of the signed-in visitor, or null. A forged, broken or old token is nobody. */
export async function signedInName(request: Request = useRequest()): Promise<string | null> {
	const token = readCookie(request, 'session');
	if (!token) return null;
	const session = await jwtVerify(token, key(), { algorithms: ['HS256'] }).then(
		({ payload }) => payload as { user?: { id?: unknown } },
		() => null,
	);
	const id = session?.user?.id;
	if (typeof id !== 'number') return null;
	const db = await database();
	const [user] = await db.all<{ username: string }>('SELECT username FROM users WHERE id = $1', [
		id,
	]);
	return user?.username ?? null;
}

export type Entered = { ok: true; userId: number; name: string } | { ok: false; error: string };

const WRONG = 'Invalid username or password. Please try again.';
const TAKEN = 'Username already taken. Please try again.';
// Compared when no such user exists, so the answer takes as long and does not tell which names are taken.
const NOBODY = bcrypt.hashSync('nobody', 10);

export async function signIn(username: string, password: string): Promise<Entered> {
	const db = await database();
	const [user] = await db.all<{ id: number; username: string; password_hash: string }>(
		'SELECT id, username, password_hash FROM users WHERE username = $1',
		[username],
	);
	const right = await bcrypt.compare(password, user?.password_hash ?? NOBODY);
	return user && right
		? { ok: true, userId: user.id, name: user.username }
		: { ok: false, error: WRONG };
}

export async function signUp(username: string, password: string): Promise<Entered> {
	const db = await database();
	if ((await db.all('SELECT id FROM users WHERE username = $1', [username])).length > 0)
		return { ok: false, error: TAKEN };
	const hash = await bcrypt.hash(password, 10);
	// Two sign-ups with one name at once: the unique column lets one in, and the other gets no row back.
	const [user] = await db.all<{ id: number; username: string }>(
		'INSERT INTO users (username, password_hash) VALUES ($1, $2) ON CONFLICT (username) DO NOTHING RETURNING id, username',
		[username, hash],
	);
	return user ? { ok: true, userId: user.id, name: user.username } : { ok: false, error: TAKEN };
}
