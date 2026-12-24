import { expect, test, vi } from 'vite-plus/test';

// A link pressed signed out led to /login?redirectTo=/_markless/fragment/settings/profile/connections, and signing in to that piece of a page.
test('a guarded page asked for by the router names its own address to come back to after signing in', async () => {
	for (const [name, value] of Object.entries({ SESSION_SECRET: 'made-up', HONEYPOT_SECRET: 'made-up', DATABASE_URL: 'file::memory:' })) vi.stubEnv(name, value);
	const { runLoader } = await import('../server/loaders.ts');
	for (const asked of ['/_markless/fragment/settings/profile/connections?a=1', '/api/load/connections?url=%2Fsettings', '/settings/profile/connections?a=1']) {
		const loaded = await runLoader('connections', new Request(`http://app.test${asked}`), 'http://app.test/settings/profile/connections?a=1', {});
		expect(loaded.redirect).toBe('/login?redirectTo=%2Fsettings%2Fprofile%2Fconnections%3Fa%3D1');
	}
	vi.unstubAllEnvs();
});
