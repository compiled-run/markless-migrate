import { markless } from '@markless/core/vite';
import { router } from '@markless/router/vite';
import { defineConfig } from 'vite-plus';

// How long the original keeps a shared page and its data: two hours.
const shared = { swr: 60 * 60 * 2 };

export default defineConfig({
	plugins: [markless(), router()],
	nitro: {
		// The order pages read the visitor's cookies through nitro's useRequest().
		experimental: { asyncContext: true },
		// Pages every visitor shares. What is a visitor's own (cart count, name) is never in them: see lib/visitor.tsrx.
		routeRules: {
			'/': shared,
			'/products/**': shared,
			'/order': { headers: { 'cache-control': 'private, no-store' } },
			'/order-history': { headers: { 'cache-control': 'private, no-store' } },
		},
	},
	test: { passWithNoTests: true },
	lint: { categories: { correctness: 'error' } },
	fmt: {
		useTabs: true,
		tabWidth: 4,
		printWidth: 100,
		singleQuote: true,
		ignorePatterns: ['**/*.tsrx', 'pnpm-workspace.yaml'],
	},
});
