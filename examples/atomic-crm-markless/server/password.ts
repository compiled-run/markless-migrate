// Password hashes. bcrypt (cost 10, what GoTrue writes) is JavaScript here and takes most of what a Worker may spend on a
// request (deploy/spend-guard: 100 ms of processor), so where the app runs on D1 a new hash is PBKDF2-SHA256 by the
// runtime's own WebCrypto, with the most rounds a Worker allows (100,000). Both kinds are read everywhere.
import { timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';

const ROUNDS = 100_000;
const KIND = 'pbkdf2-sha256';

async function derived(password: string, salt: Uint8Array, rounds: number): Promise<Buffer> {
	const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
	return Buffer.from(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds }, key, 256));
}

export async function pbkdf2Hash(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	return `$${KIND}$${ROUNDS}$${Buffer.from(salt).toString('base64url')}$${(await derived(password, salt, ROUNDS)).toString('base64url')}`;
}

export const hashPassword = (password: string): Promise<string> => (process.env.PASSWORD_HASH === 'pbkdf2' ? pbkdf2Hash(password) : bcrypt.hash(password, 10));

export async function passwordMatches(password: string, hash: string): Promise<boolean> {
	const [, kind, rounds, salt, expected] = hash.split('$');
	if (kind !== KIND) return bcrypt.compare(password, hash);
	const want = Buffer.from(expected!, 'base64url');
	const got = await derived(password, Buffer.from(salt!, 'base64url'), Number(rounds));
	return got.length === want.length && timingSafeEqual(got, want);
}
