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
	// The version this port was made from: the preferences page says it, as the original's build does
	define: { 'process.env.currentVersion': JSON.stringify('3.5.1') },
	nitro: {
		experimental: { asyncContext: true },
		traceDeps: ['better-sqlite3*'],
		routeRules: { '/script.js': tracker, '/recorder.js': tracker },
	},
	test: {
		include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
	},
	// src, tests, public and prisma are the original's own files
	lint: {
		categories: { correctness: 'error' },
		ignorePatterns: ['src', 'tests', 'public', 'prisma', '.output', 'pages/teams/[[]teamId[]]'],
	},
	fmt: {
		useTabs: true,
		tabWidth: 4,
		printWidth: 120,
		singleQuote: true,
		ignorePatterns: [
			'styles/zen.css',
			'**/*.tsrx',
			'src',
			'tests',
			'public',
			'api',
			'prisma',
			'pnpm-workspace.yaml',
		],
	},
});
