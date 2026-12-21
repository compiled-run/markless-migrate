// Signed cookie sessions in the exact format the original's framework writes (React Router's
// createCookieSessionStorage): the value is base64 of the URI-escaped JSON, then "." and an HMAC-SHA256
// signature in unpadded base64, serialized by the `cookie` package. The original's own test fixtures sign
// `en_session` cookies this way, so the port must read them.
import * as cookie from 'cookie';

type CookieOptions = cookie.SerializeOptions & { secrets?: string[] };
export type SessionData = Record<string, unknown>;

const encoder = new TextEncoder();

async function key(secret: string, usages: KeyUsage[]) {
	return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, usages);
}

async function sign(value: string, secret: string) {
	const signature = await crypto.subtle.sign('HMAC', await key(secret, ['sign']), encoder.encode(value));
	return `${value}.${btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/=+$/, '')}`;
}

async function unsign(signed: string, secret: string): Promise<string | false> {
	const index = signed.lastIndexOf('.');
	const value = signed.slice(0, index);
	const hash = signed.slice(index + 1);
	try {
		const bytes = Uint8Array.from(atob(hash), (c) => c.charCodeAt(0));
		const valid = await crypto.subtle.verify('HMAC', await key(secret, ['verify']), bytes, encoder.encode(value));
		return valid ? value : false;
	} catch {
		return false;
	}
}

// The legacy escape/unescape pair the original's framework uses around encodeURIComponent.
function legacyEscape(value: string) {
	let result = '';
	for (const chr of value) {
		if (/[\w*+\-./@]/.test(chr)) result += chr;
		else {
			const code = chr.charCodeAt(0);
			result += code < 256 ? `%${code.toString(16).padStart(2, '0')}` : `%u${code.toString(16).padStart(4, '0').toUpperCase()}`;
		}
	}
	return result;
}

function legacyUnescape(value: string) {
	let result = '';
	let index = 0;
	while (index < value.length) {
		const chr = value.charAt(index++);
		if (chr === '%') {
			if (value.charAt(index) === 'u') {
				const part = value.slice(index + 1, index + 5);
				if (/^[\da-f]{4}$/i.test(part)) {
					result += String.fromCharCode(parseInt(part, 16));
					index += 5;
					continue;
				}
			} else {
				const part = value.slice(index, index + 2);
				if (/^[\da-f]{2}$/i.test(part)) {
					result += String.fromCharCode(parseInt(part, 16));
					index += 2;
					continue;
				}
			}
		}
		result += chr;
	}
	return result;
}

const encodeData = (value: unknown) => btoa(legacyUnescape(encodeURIComponent(JSON.stringify(value))));
function decodeData(value: string): unknown {
	try {
		return JSON.parse(decodeURIComponent(legacyEscape(atob(value))));
	} catch {
		return {};
	}
}

export function createCookie(name: string, cookieOptions: CookieOptions = {}) {
	const { secrets = [], ...options } = { path: '/', sameSite: 'lax' as const, ...cookieOptions };
	return {
		name,
		get expires() {
			return options.maxAge !== undefined ? new Date(Date.now() + options.maxAge * 1000) : options.expires;
		},
		async parse(cookieHeader: string | null): Promise<unknown> {
			if (!cookieHeader) return null;
			const cookies = cookie.parse(cookieHeader);
			if (!(name in cookies)) return null;
			const value = cookies[name];
			if (typeof value !== 'string' || value === '') return '';
			for (const secret of secrets) {
				const unsigned = await unsign(value, secret);
				if (unsigned !== false) return decodeData(unsigned);
			}
			return secrets.length ? null : decodeData(value);
		},
		async serialize(value: unknown, serializeOptions: cookie.SerializeOptions = {}) {
			let encoded = value === '' ? '' : encodeData(value);
			if (encoded && secrets.length) encoded = await sign(encoded, secrets[0]!);
			return cookie.serialize(name, encoded, { ...options, ...serializeOptions });
		},
	};
}

export type Session = {
	readonly data: SessionData;
	has(name: string): boolean;
	get<T = unknown>(name: string): T | undefined;
	set(name: string, value: unknown): void;
	flash(name: string, value: unknown): void;
	unset(name: string): void;
};

const flashName = (name: string) => `__flash_${name}__`;

function createSession(initial: SessionData): Session {
	const map = new Map(Object.entries(initial));
	return {
		get data() {
			return Object.fromEntries(map);
		},
		has: (name) => map.has(name) || map.has(flashName(name)),
		get<T>(name: string) {
			if (map.has(name)) return map.get(name) as T;
			const flash = flashName(name);
			if (map.has(flash)) {
				const value = map.get(flash);
				map.delete(flash);
				return value as T;
			}
			return undefined;
		},
		set: (name, value) => void map.set(name, value),
		flash: (name, value) => void map.set(flashName(name), value),
		unset: (name) => void map.delete(name),
	};
}

export function createCookieSessionStorage(cookieOptions: CookieOptions & { name: string }) {
	const { name, ...options } = cookieOptions;
	const sessionCookie = createCookie(name, options);
	return {
		cookie: sessionCookie,
		async getSession(cookieHeader?: string | null) {
			const data = cookieHeader ? await sessionCookie.parse(cookieHeader) : null;
			return createSession(data && typeof data === 'object' ? (data as SessionData) : {});
		},
		async commitSession(session: Session, serializeOptions?: cookie.SerializeOptions) {
			const serialized = await sessionCookie.serialize(session.data, serializeOptions);
			if (serialized.length > 4096) throw new Error(`Cookie length will exceed browser maximum. Length: ${serialized.length}`);
			return serialized;
		},
		async destroySession(_session?: Session, serializeOptions?: cookie.SerializeOptions) {
			return sessionCookie.serialize('', { ...serializeOptions, maxAge: undefined, expires: new Date(0) });
		},
	};
}
