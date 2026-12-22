import { expect, test } from 'vite-plus/test';
import { name, SHOP, unescape, Visitor } from './shop.ts';

/** A random shelf's products: pages nobody is likely to have asked for yet. */
async function shelf() {
	const guest = new Visitor();
	const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;
	const links = async (path: string, shape: RegExp) =>
		[...(await (await guest.ask(path)).text()).matchAll(shape)].map((m) => m[1]!);
	const category = pick(await links('/', /href="(\/products\/[^"/]+)"/g));
	// Shelves with no product or one are there too; take one of the usual size.
	const path = pick((await links(category, /href="(\/products\/[^"/]+\/[^"/]+)"/g)).slice(3));
	const products = await links(path, /href="(\/products\/[^"/]+\/[^"/]+\/[^"/]+)"/g);
	return { path, products: products.map((href) => ({ href, slug: href.split('/').at(-1)! })) };
}

test('120 visitors at once: a shared page is the same for all and holds no name, cart or token', async () => {
	const { products } = await shelf();
	const visitors = await Promise.all(
		Array.from({ length: 120 }, async (_, i) => {
			const visitor = new Visitor(
				`10.${i}.${Math.floor(Math.random() * 250)}.${Date.now() % 250}`,
			);
			const username = i % 2 ? name(`zz${i}`) : null;
			if (username)
				expect(
					await visitor.post('/api/sign-up', { username, password: `pw-${username}` }),
				).toMatchObject({ name: username });
			const product = products[i % products.length]!;
			const quantity = (i % 90) + 1;
			await visitor.post('/api/cart/add', {
				productSlug: product.slug,
				quantity: String(quantity),
			});
			return { visitor, username, product, quantity };
		}),
	);
	const secrets = visitors.flatMap(({ visitor, username }) =>
		username
			? [
					username,
					visitor.cookies.get('session')!,
					visitor.cookies.get('session')!.split('.')[2]!,
				]
			: [],
	);
	expect(new Set(secrets).size).toBe(180);

	// Pages asked for by all of them at the same moment, so whoever comes first fills the cache.
	const cold = products.slice(20, 26).map(({ href }) => href);
	for (const path of ['/', ...cold, ...cold.map((at) => `/_markless/fragment${at}`)]) {
		const answers = await Promise.all(
			visitors.map(async ({ visitor }) => {
				const response = await visitor.ask(path);
				return {
					status: response.status,
					cookies: response.headers.getSetCookie(),
					cache: response.headers.get('cache-control'),
					body: await response.text(),
				};
			}),
		);
		expect(new Set(answers.map(({ body }) => body)).size, path).toBe(1);
		const first = answers[0]!;
		expect(first).toMatchObject({
			status: 200,
			cookies: [],
			cache: 'public, max-age=7200, s-maxage=7200',
		});
		for (const secret of secrets) expect(first.body.includes(secret), path).toBe(false);
	}

	// Their own pages: each sees its own, and no cache may keep it.
	for (const path of ['/api/visitor', '/order', '/_markless/fragment/order', '/order-history'])
		await Promise.all(
			visitors.map(async ({ visitor, username, product, quantity }) => {
				const response = await visitor.ask(path);
				expect(response.headers.get('cache-control')).toBe('private, no-store');
				if (path === '/api/visitor')
					return expect(await response.json()).toEqual({
						name: username,
						count: quantity,
					});
				const html = unescape(await response.text());
				for (const secret of secrets) expect(html.includes(secret)).toBe(false);
				if (path === '/order-history')
					return expect(html.includes('Log in to view order history')).toBe(
						username === null,
					);
				const lines = [...html.matchAll(/href="(\/products\/[^"/]+\/[^"/]+\/[^"/]+)"/g)];
				expect(lines.map((m) => m[1])).toEqual([product.href]);
				expect(html).toContain(`<p>${quantity}</p>`);
			}),
		);
});

test('a page and its in-place part never answer for each other, whichever is asked for first', async () => {
	const { products } = await shelf();
	const guest = new Visitor();
	const [a, b] = products.slice(-2).map(({ href }) => href) as [string, string];
	const text = async (path: string) => (await guest.ask(path)).text();
	const part = await text(`/_markless/fragment${a}`);
	const page = await text(a);
	expect(page).toContain('rel="preload"');
	expect(page).not.toBe(part);
	const whole = await text(b);
	expect(await text(`/_markless/fragment${b}`)).not.toBe(whole);
});

test('a cached page is compressed, and the same words either way', async () => {
	const { path } = await shelf();
	const raw = await fetch(SHOP + path, { headers: { 'accept-encoding': 'identity' } });
	const small = await fetch(SHOP + path, { headers: { 'accept-encoding': 'gzip, br' } });
	const plain = await raw.text();
	expect(raw.headers.get('content-encoding')).toBeNull();
	expect(small.headers.get('content-encoding')).toBe('br');
	expect(Number(small.headers.get('content-length'))).toBeLessThan(plain.length / 5);
	expect(await small.text()).toBe(plain);
});

test('another site cannot make a visitor add, remove, sign in or sign out', async () => {
	const body = () => new URLSearchParams({ productSlug: 'x', username: 'a', password: 'b' });
	for (const path of [
		'/api/cart/add',
		'/api/cart/remove',
		'/api/sign-in',
		'/api/sign-up',
		'/api/sign-out',
	]) {
		const response = await fetch(SHOP + path, {
			method: 'POST',
			body: body(),
			headers: { origin: 'https://elsewhere.example' },
		});
		expect(response.status, path).toBe(403);
		expect(response.headers.getSetCookie()).toEqual([]);
	}
});

test('a forged or broken token is nobody, and a broken cart is empty', async () => {
	const visitor = new Visitor();
	const token = (alg: string, signature: string) =>
		`${btoa(`{"alg":"${alg}"}`)}.${btoa('{"user":{"id":1}}')}.${signature}`.replaceAll('=', '');
	for (const session of [token('none', ''), token('HS256', 'AAAA'), 'x', 'a.b.c', '%']) {
		visitor.cookies.set('session', session);
		visitor.cookies.set('cart', '%5B%7B%22productSlug%22%3A1%7D%5D');
		expect(await visitor.who()).toEqual({ name: null, count: 0 });
		expect((await visitor.ask('/order')).status).toBe(200);
		expect(await (await visitor.ask('/order-history')).text()).toContain(
			'Log in to view order history',
		);
	}
});
