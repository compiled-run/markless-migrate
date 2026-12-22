import tailwindcss from '@tailwindcss/vite';
import { markless } from '@markless/core/vite';
import { router } from '@markless/router/vite';
import { defineConfig } from 'vite-plus';

export default defineConfig({
	// Links fetch their page when pressed, as the original's router does.
	plugins: [tailwindcss(), markless(), router({ prefetch: false })],
	nitro: {
		experimental: { asyncContext: true },
		// The generated Prisma clients load their query engine from beside their own files, so they stay packages
		// in node_modules that the build traces and copies instead of bundling.
		traceDeps: ['@epic-port/prisma-sqlite*', '@epic-port/prisma-postgres*'],
	},
	test: {
		passWithNoTests: true,
	},
	lint: {
		categories: { correctness: 'error' },
	},
	fmt: {
		useTabs: true,
		tabWidth: 4,
		printWidth: 100,
		singleQuote: true,
		// oxfmt 0.68 ends each page's template with `;`, which the Markless docs do not write,
		// and pnpm rewrites pnpm-workspace.yaml in its own layout whenever it records a setting.
		ignorePatterns: ['**/*.tsrx', 'pnpm-workspace.yaml'],
	},
});
