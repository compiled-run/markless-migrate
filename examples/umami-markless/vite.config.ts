import { fileURLToPath } from 'node:url';
import { markless } from '@markless/core/vite';
import { router } from '@markless/router/vite';
import { ui } from '@markless/ui/vite';
import { defineConfig } from 'vite-plus';

// The original's next.config.ts sends these with the tracker and the recorder, which other sites load.
const tracker = {
	headers: { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=86400, must-revalidate' },
};

// The original's vitest.config.ts fills these in for the tracker's tests; its build does so for script.js
const trackerNames = {
	name: 'tracker-names',
	transform: (code: string, id: string) =>
		id.includes('/src/tracker/')
			? code.replaceAll('__COLLECT_API_HOST__', '').replaceAll('__COLLECT_API_ENDPOINT__', '/api/send')
			: undefined,
};

// The replay player carries a copy of postcss that reads Node's Buffer in code no page runs. Markless refuses the build
// for it and has no way to say otherwise (LOG 58), so the name is made one a browser can read.
const playerInBrowser = {
	name: 'player-in-browser',
	enforce: 'pre' as const,
	transform: (code: string, id: string) =>
		id.includes('/rrweb-player/dist/') ? code.replace(/(?<![\w.$])Buffer\b/g, 'globalThis.Buffer') : undefined,
};

export default defineConfig({
	// The original's tests are of its own server code and its tracker: plain files, no pages
	plugins: process.env.VITEST ? [trackerNames] : [playerInBrowser, ui(), markless(), router()],
	resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
	// The version this port was made from: the preferences page says it, as the original's build does
	define: { 'process.env.currentVersion': JSON.stringify('3.5.1') },
	nitro: {
		experimental: { asyncContext: true },
		traceDeps: ['better-sqlite3*'],
		routeRules: { '/script.js': tracker, '/recorder.js': tracker },
	},
	test: {
		environment: 'jsdom',
		setupFiles: ['./test/setup.ts'],
		// Never connected to: only the kind of database is read from it
		env: { DATABASE_URL: 'postgresql://nobody@localhost:1/none' },
		include: ['src/**/*.test.ts', 'test/**/*.test.ts', 'tests/api/coverage/**/*.test.ts'],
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
