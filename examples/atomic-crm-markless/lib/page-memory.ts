// What the page shown holds for itself (how many tasks a group shows), kept while the server draws the same page again
// (lib/refresh.ts): sent in a cookie for that one request, forgotten with the page. Rows that hold a component can only
// come from the server (LOG M11), so what adds rows to a page that stays is told here, then drawn by `refresh`.
const COOKIE = 'atomic_page';
let path = '';
let held: Record<string, unknown> = {};

export function keep(key: string, value: unknown): void {
	held = { ...(path === location.pathname ? held : {}), [key]: value };
	path = location.pathname;
}

/** In the browser; on the server the request's cookie has it (server/client.ts). */
export const keptHere = (key: string): unknown => (path === location.pathname ? held[key] : undefined);

/** Hands it to the server for the next request; the function given back takes it away again. */
export function send(): () => void {
	if (path !== location.pathname || !Object.keys(held).length) return () => {};
	document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify(held))};path=/;samesite=lax`;
	return () => {
		document.cookie = `${COOKIE}=;path=/;max-age=0`;
	};
}

export function received(cookies: string, key: string): unknown {
	const found = cookies.split('; ').find((c) => c.startsWith(`${COOKIE}=`));
	try {
		return found ? (JSON.parse(decodeURIComponent(found.slice(COOKIE.length + 1))) as Record<string, unknown>)[key] : undefined;
	} catch {
		return undefined;
	}
}
