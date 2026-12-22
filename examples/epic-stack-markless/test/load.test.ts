import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test';

// The browser's half of load(): the tests' own environment is the server's.
beforeEach(() => vi.stubEnv('SSR', false));
afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

// A link press writes the next note's address while this note is still on the screen, and Back does so for longer: what this
// note asks for then must name this note alone, never the next one's address with this one's id.
test('a page asks for its own address and params, whatever the address bar says', async () => {
	const { load } = await import('../lib/load.ts');
	const asked: URL[] = [];
	vi.stubGlobal('location', new URL('http://app.test/users/kody/notes/next'));
	vi.stubGlobal('fetch', async (path: string) => {
		asked.push(new URL(path, 'http://app.test'));
		return Response.json({ status: 200, params: { noteId: 'shown' } });
	});

	await load('note', new URL('http://app.test/users/kody/notes/shown?a=1'), { username: 'kody', noteId: 'shown' });

	expect(asked.map((url) => [url.pathname, url.searchParams.get('url'), JSON.parse(url.searchParams.get('params')!)])).toEqual([
		['/api/load/note', '/users/kody/notes/shown?a=1', { username: 'kody', noteId: 'shown' }],
	]);
});
