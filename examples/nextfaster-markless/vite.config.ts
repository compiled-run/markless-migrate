import { markless } from '@markless/core/vite';
import { router } from '@markless/router/vite';
import { defineConfig } from 'vite-plus';

// How long the original keeps a shared page and its data: two hours.
const shared = { cache: { swr: true, maxAge: 60 * 60 * 2, varies: ['x-page-part'] } };
// The collections are named here because /order and /order-history sit beside them and must never be shared.
const collections = [
	'digital-art',
	'drawing-and-sketching',
	'framing-and-display',
	'jewellery-making',
	'kids-and-classroom',
	'painting-supplies',
	'paper-and-cardstock',
	'printmaking',
	'sculpture-and-modelling',
	'studio-furniture',
	'textile-crafts',
	'woodworking',
];

export default defineConfig({
	// Every link in view is fetched before it is pressed, as the original does; Markless's own default is six of them.
	plugins: [markless(), router({ prefetch: { viewport: 'fast' } })],
	nitro: {
		// The order pages read the visitor's cookies through nitro's useRequest().
		experimental: { asyncContext: true },
		// The shop has over 100,000 pages: the cache keeps the 500 last asked for, not all of them.
		storage: { cache: { driver: 'lru-cache', max: 500 } },
		// Pages every visitor shares. What is a visitor's own (cart count, name) is never in them: see lib/visitor.tsrx.
		routeRules: {
			'/': shared,
			'/products/**': shared,
			...Object.fromEntries(collections.map((slug) => [`/${slug}`, shared])),
			'/order': { headers: { 'cache-control': 'private, no-store' } },
			'/order-history': { headers: { 'cache-control': 'private, no-store' } },
		},
	},
	test: { testTimeout: 60_000 },
	lint: { categories: { correctness: 'error' } },
	fmt: {
		useTabs: true,
		tabWidth: 4,
		printWidth: 100,
		singleQuote: true,
		ignorePatterns: ['**/*.tsrx', 'pnpm-workspace.yaml'],
	},
});
