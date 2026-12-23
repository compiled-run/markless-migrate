// Response helpers the original takes from its framework and utils: redirect, data, safeRedirect, header merging,
// and the trusted origin used for links in emails.

export function redirect(url: string, init: ResponseInit | number = 302) {
	const responseInit = typeof init === 'number' ? { status: init } : { status: 302, ...init };
	const headers = new Headers(responseInit.headers);
	headers.set('location', url);
	return new Response(null, { ...responseInit, headers });
}

export function data(value: unknown, init: ResponseInit = {}) {
	const headers = new Headers(init.headers);
	headers.set('content-type', 'application/json; charset=utf-8');
	return new Response(JSON.stringify(value), { ...init, headers });
}

export function safeRedirect(to: unknown, defaultRedirect = '/') {
	if (!to || typeof to !== 'string') return defaultRedirect;
	const trimmed = to.trim();
	if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\') || trimmed.includes('..')) {
		return defaultRedirect;
	}
	return trimmed;
}

export function combineHeaders(...headers: Array<HeadersInit | null | undefined>) {
	const combined = new Headers();
	for (const header of headers) {
		if (!header) continue;
		for (const [key, value] of new Headers(header).entries()) combined.append(key, value);
	}
	return combined;
}

/** An error page answer, as the original's `invariantResponse` and `data(..., { status })` throw. */
export function errorResponse(message: string, status: number) {
	return new Response(message, { status, headers: { 'content-type': 'text/plain;charset=UTF-8' } });
}

function allowedHosts() {
	return (process.env.ALLOWED_HOSTS ?? '')
		.split(',')
		.map((host: string) => host.trim().toLowerCase())
		.filter(Boolean);
}

function isLocalhost(host: string) {
	return ['localhost', '127.0.0.1', '[::1]'].includes(host.replace(/:\d+$/, ''));
}

function trustedHost(requestHost?: string | null) {
	const host = requestHost?.trim().toLowerCase() ?? '';
	const hosts = allowedHosts();
	if (host && (hosts.includes(host) || isLocalhost(host))) return host;
	return hosts[0] ?? null;
}

export function getDomainUrl(request: Request) {
	const requestHost = request.headers.get('X-Forwarded-Host') ?? request.headers.get('host') ?? new URL(request.url).host;
	const host = trustedHost(requestHost) ?? `localhost:${process.env.PORT || 3000}`;
	const protocol = request.headers.get('X-Forwarded-Proto') === 'https' ? 'https' : 'http';
	return `${protocol}://${host}`;
}
