import { markless } from '@markless/core/vite';
import { router } from '@markless/router/vite';
import { defineConfig, type Plugin } from 'vite-plus';
// `nitro` as a setting of this file.
import type {} from 'nitro/vite';

const file = (path: string) => new URL(path, import.meta.url).pathname;
// A Cloudflare build reads D1 through its binding and carries neither node:sqlite nor pg (package.json "imports": `#db`).
const worker = /^cloudflare/.test(process.env.NITRO_PRESET ?? '');

/** Every page whole, not in pieces. The router sends what it has after 10 ms, here never more than an empty page as the database
 * is a network away, and such a page comes without the table its links are fetched ahead by. The router has the setting
 * (`render` in createServerEntry) but its plugin takes none for it (0.25.0). */
const wholePages = (): Plugin => ({
	name: 'atomic-crm:whole-pages',
	transform(code, id) {
		if (!id.startsWith('\0virtual:markless-router/server-entry')) return;
		const start = 'createServerEntry({';
		if (!code.includes(start)) throw new Error('the router makes its server entry in another way: see wholePages in vite.config.ts');
		return { code: code.replace(start, `${start} render: 'blocking',`), map: null };
	},
});

/** Which build a page is from (lib/build.ts). */
const build = JSON.stringify((process.env.GITHUB_SHA ?? '').slice(0, 12) || Date.now().toString(36));

export default defineConfig({
	define: { __ATOMIC_BUILD__: build },
	plugins: [markless(), router(), wholePages()],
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
		ignorePatterns: ['**/*.tsui', 'pnpm-workspace.yaml'],
	},
});
