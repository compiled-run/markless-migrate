import { beforeAll, expect, test, vi } from 'vite-plus/test';

beforeAll(() => vi.stubEnv('SESSION_SECRET', 'made-up'));

// A page loaded ahead between a save's answer and the page it leads to took the one-time toast with it, and nobody saw it.
test('a page loaded ahead leaves the toast for the page that is shown', async () => {
	const { aheadOfToast, createToastHeaders, getToast } = await import('../server/toast.ts');
	const cookie = (await createToastHeaders({ description: 'Saved' })).get('set-cookie')!.split(';')[0]!;
	const ask = (headers: Record<string, string>) => new Request('http://app.test/', { headers });

	const ahead = ask({ cookie, purpose: 'prefetch' });
	expect(aheadOfToast(ahead)).toBe(true);
	expect((await getToast(ahead)).setCookie).toBeNull();

	const visit = await getToast(ask({ cookie }));
	expect(visit.toast?.description).toBe('Saved');
	expect(visit.setCookie).toContain('en_toast=;');

	expect(aheadOfToast(ask({ purpose: 'prefetch' }))).toBe(false);
	expect(aheadOfToast(ask({ cookie: 'en_toast=', purpose: 'prefetch' }))).toBe(false);
});
