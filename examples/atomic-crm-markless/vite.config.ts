import { markless } from '@markless/core/vite';
import { router } from '@markless/router/vite';
import { defineConfig } from 'vite-plus';

const file = (path: string) => new URL(path, import.meta.url).pathname;
// A Cloudflare build reads D1 through its binding and carries neither node:sqlite nor pg (package.json "imports": `#db`).
const worker = /^cloudflare/.test(process.env.NITRO_PRESET ?? '');

export default defineConfig({
	plugins: [markless(), router()],
	...(worker ? { resolve: { alias: { '#db': file('./server/db-worker.ts') } } } : {}),
	// Pages read data on the server as the visitor whose request they answer (server/client.ts reads nitro's useRequest()).
	nitro: { experimental: { asyncContext: true } },
	test: {
		passWithNoTests: true,
		// The same tests on a local D1 in the real Workers runtime.
		alias: process.env.TEST_D1 ? { '#db': file('./test/d1-local.ts') } : {},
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
