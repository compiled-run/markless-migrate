// lib/zone.ts on the server: the time zone the visitor's browser put in the `atomic_zone` cookie, for the request being
// answered. Imported by middleware/request.ts, which runs before every page.
import { useRequest } from 'nitro/context';

const known = new Map<string, boolean>();
function valid(timeZone: string): boolean {
	let ok = known.get(timeZone);
	if (ok === undefined) {
		try {
			new Intl.DateTimeFormat('en', { timeZone });
			ok = true;
		} catch {
			ok = false;
		}
		if (known.size < 1000) known.set(timeZone, ok);
	}
	return ok;
}

(globalThis as { __atomicZone?: () => string | undefined }).__atomicZone = () => {
	let cookie: string | null;
	try {
		cookie = useRequest().headers.get('cookie');
	} catch {
		return undefined; // outside a request
	}
	const found = /(?:^|;\s*)atomic_zone=([\w%/+-]{1,80})/.exec(cookie ?? '');
	if (!found) return undefined;
	let timeZone: string;
	try {
		timeZone = decodeURIComponent(found[1]!);
	} catch {
		return undefined;
	}
	return valid(timeZone) ? timeZone : undefined;
};
