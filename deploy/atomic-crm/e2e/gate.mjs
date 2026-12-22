// Preloaded by run.sh when GATE=user:password is set: requests Node makes to the port carry the gate's password.
const origin = new URL(process.env.PLAYWRIGHT_BASE_URL).origin;
const plain = globalThis.fetch;
globalThis.fetch = (input, init) => {
	const request = new Request(input, init);
	if (new URL(request.url).origin !== origin) return plain(request);
	const headers = new Headers(request.headers);
	headers.set('authorization', `Basic ${btoa(process.env.GATE)}`);
	return plain(new Request(request, { headers }));
};
