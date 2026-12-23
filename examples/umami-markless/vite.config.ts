import { fileURLToPath } from 'node:url';
import { markless } from '@markless/core/vite';
import { router } from '@markless/router/vite';
import { ui } from '@markless/ui/vite';
import { defineConfig } from 'vite-plus';

// The original's next.config.ts sends these with the tracker and the recorder, which other sites load.
const tracker = {
	headers: { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=86400, must-revalidate' },
};

export default defineConfig({
	plugins: [ui(), markless(), router()],
	resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
	nitro: {
		experimental: { asyncContext: true },
		traceDeps: ['better-sqlite3*'],
		routeRules: { '/script.js': tracker, '/recorder.js': tracker },
	},
	test: {
		include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
	},
	lint: { categories: { correctness: 'error' } },
	fmt: {
		useTabs: true,
		tabWidth: 4,
		printWidth: 120,
		singleQuote: true,
		ignorePatterns: ['**/*.tsrx', 'src', 'tests', 'public', 'api', 'prisma', 'pnpm-workspace.yaml'],
	},
});
