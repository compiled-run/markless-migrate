export function readCookie(request: Request, name: string): string | undefined {
	for (const part of request.headers.get('cookie')?.split(';') ?? []) {
		const at = part.indexOf('=');
		if (at < 0 || part.slice(0, at).trim() !== name) continue;
		try {
			return decodeURIComponent(part.slice(at + 1).trim());
		} catch {
			return undefined;
		}
	}
	return undefined;
}

export const cookieNames = (request: Request): string[] =>
	(request.headers.get('cookie')?.split(';') ?? [])
		.map((part) => part.split('=')[0]!.trim())
		.filter((name) => /^[\w-]+$/.test(name));

export function cookie(
	name: string,
	value: string,
	options: { maxAge: number; sameSite: 'Lax' | 'Strict' },
): string {
	return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${options.maxAge}; HttpOnly; Secure; SameSite=${options.sameSite}`;
}
