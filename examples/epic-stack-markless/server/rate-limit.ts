// The original's express-rate-limit set-up (server/index.ts): per client per minute, 10 writes to the sign-in and
// settings paths, 100 other writes, 1000 reads (10 to /verify). Outside production, or with
// PLAYWRIGHT_TEST_BASE_URL set, every limit is 10,000 times higher, as the original's tests need.
const strongPaths = ['/login', '/signup', '/verify', '/admin', '/onboarding', '/forgot-password', '/reset-password', '/settings/profile', '/resources/login', '/resources/verify'];
const windows = new Map<string, { count: number; reset: number }>();

export function rateLimit(request: Request, pathname: string, client: string): Response | Headers {
	const multiple = process.env.NODE_ENV !== 'production' || process.env.PLAYWRIGHT_TEST_BASE_URL ? 10_000 : 1;
	const write = request.method !== 'GET' && request.method !== 'HEAD';
	const strong = strongPaths.some((path) => pathname.includes(path));
	const [tier, limit] = write
		? strong
			? ['strongest', 10 * multiple]
			: ['strong', 100 * multiple]
		: pathname.includes('/verify')
			? ['strongest', 10 * multiple]
			: ['general', 1000 * multiple];
	const now = Date.now();
	const key = `${tier}:${client}`;
	let entry = windows.get(key);
	if (!entry || entry.reset <= now) {
		entry = { count: 0, reset: now + 60_000 };
		windows.set(key, entry);
	}
	entry.count++;
	const headers = new Headers({
		'RateLimit-Policy': `${limit};w=60`,
		'RateLimit-Limit': String(limit),
		'RateLimit-Remaining': String(Math.max(0, limit - entry.count)),
		'RateLimit-Reset': String(Math.ceil((entry.reset - now) / 1000)),
	});
	if (entry.count > limit) {
		headers.set('content-type', 'text/html; charset=utf-8');
		return new Response('Too many requests, please try again later.', { status: 429, headers });
	}
	return headers;
}
