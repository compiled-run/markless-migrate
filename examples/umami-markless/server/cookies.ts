import { useRequest } from 'nitro/context';

export const SESSION_COOKIE = 'umami.session';
/** The page asked for before signing in, kept a minute. */
export const ASKED_COOKIE = 'umami.asked';

export function readCookie(name: string, request: Request = useRequest()): string | undefined {
	for (const part of request.headers.get('cookie')?.split('; ') ?? []) {
		if (!part.startsWith(`${name}=`)) continue;
		try {
			return decodeURIComponent(part.slice(name.length + 1));
		} catch {
			return undefined;
		}
	}
	return undefined;
}
