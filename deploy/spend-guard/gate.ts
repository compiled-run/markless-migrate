// Runs inside a port Worker before the app: copied next to the app's entry with its types stripped, so it imports nothing.
interface RateLimit {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface GateEnv {
	PORT_PASSWORD?: string;
	PORT_RATE_LIMIT?: RateLimit;
	PORT_RATE_LIMIT_ALL?: RateLimit;
}

type FetchHandler = (request: Request, env: GateEnv, ctx: unknown) => Response | Promise<Response>;

export const NOINDEX = 'noindex, nofollow, noarchive';

function answer(status: number, text: string, extra: Record<string, string> = {}): Response {
	return new Response(text + '\n', { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': NOINDEX, ...extra } });
}

async function sameSecret(given: string, expected: string): Promise<boolean> {
	const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
	const [a, b] = await Promise.all([digest(given), digest(expected)]);
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
	return diff === 0;
}

function password(request: Request): string | undefined {
	const header = request.headers.get('authorization') ?? '';
	if (!header.startsWith('Basic ')) return undefined;
	try {
		const decoded = atob(header.slice(6));
		const colon = decoded.indexOf(':');
		return colon === -1 ? undefined : decoded.slice(colon + 1);
	} catch {
		return undefined;
	}
}

export function gated<T extends { fetch?: FetchHandler }>(app: T): T & { fetch: FetchHandler } {
	const inner = app.fetch;
	return {
		...app,
		async fetch(request: Request, env: GateEnv, ctx: unknown): Promise<Response> {
			if (!env.PORT_RATE_LIMIT || !env.PORT_RATE_LIMIT_ALL || !env.PORT_PASSWORD) return answer(503, 'This port is not configured: its rate limits or password are missing.');
			const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown';
			const [own, all] = await Promise.all([env.PORT_RATE_LIMIT.limit({ key: visitor }), env.PORT_RATE_LIMIT_ALL.limit({ key: 'all' })]);
			if (!own.success || !all.success) return answer(429, 'Too many requests.', { 'retry-after': '60' });
			const given = password(request);
			if (given === undefined || !(await sameSecret(given, env.PORT_PASSWORD))) {
				return answer(401, 'This is a private test deployment.', { 'www-authenticate': 'Basic realm="port", charset="UTF-8"' });
			}
			if (!inner) return answer(404, 'Not found.');
			const response = await inner.call(app, request, env, ctx);
			if (response.status === 101) return response;
			const out = new Response(response.body, response);
			out.headers.set('x-robots-tag', NOINDEX);
			return out;
		},
	};
}
