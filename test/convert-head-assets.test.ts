import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import * as convert from '../src/convert/index.ts';

interface HeadTag {
	readonly tag: string;
	readonly attrs: Readonly<Record<string, string>>;
}

// The build guard as the generated vite.config.ts runs it: Nitro calls its module, which hooks the end of the build.
const built = (tags: readonly HeadTag[], publicDir: string): (() => void) => {
	const source = (convert as { HEAD_ASSETS?: string }).HEAD_ASSETS;
	const setup = new Function('TAGS', 'existsSync', 'join', `return ${source}`)(tags, existsSync, join) as (nitro: object) => void;
	let compiled: () => void = () => {};
	setup({ options: { output: { publicDir } }, hooks: { hook: (name: string, run: () => void) => name === 'compiled' && (compiled = run) } });
	return compiled;
};

test('a build whose page head names a stylesheet, script or preload the output does not hold fails, naming it', async () => {
	const publicDir = await mkdtemp(join(tmpdir(), 'mm-head-assets-'));
	await mkdir(join(publicDir, 'assets'));
	await writeFile(join(publicDir, 'assets', 'app.css'), 'body{}');
	await writeFile(join(publicDir, 'assets', 'helpers.js'), '');
	const present: HeadTag[] = [
		{ tag: 'link', attrs: { rel: 'stylesheet', href: '/assets/app.css' } },
		{ tag: 'link', attrs: { rel: 'modulepreload', href: '/assets/helpers.js?v=1' } },
		// Not files a build makes: a route of the app may answer them, and another origin is not the build's.
		{ tag: 'link', attrs: { rel: 'icon', href: '/favicon.ico' } },
		{ tag: 'link', attrs: { rel: 'manifest', href: '/manifest.webmanifest' } },
		{ tag: 'link', attrs: { rel: 'stylesheet', href: 'https://fonts.example/css' } },
		{ tag: 'link', attrs: { rel: 'stylesheet', href: '//cdn.example/x.css' } },
		{ tag: 'script', attrs: {} },
		// What the platform serves itself, never the build: Vercel's Web Analytics and Speed Insights (a subset run of
		// pull request #1043 failed its build on the old site's analytics script, run 49020486399).
		{ tag: 'script', attrs: { src: '/_vercel/insights/script.js' } },
		{ tag: 'script', attrs: { src: '/_vercel/speed-insights/script.js' } },
	];
	assert.doesNotThrow(built(present, publicDir));
	const missing = [...present, { tag: 'link', attrs: { rel: 'stylesheet', href: '/assets/app.used-1.css' } }, { tag: 'script', attrs: { src: '/build/gone.js' } }];
	assert.throws(built(missing, publicDir), (error: Error) => error.message.includes('/assets/app.used-1.css, /build/gone.js') && !error.message.includes('favicon'));
});

test("convert's vite.config.ts runs the guard over the heads it wrote", () => {
	const config = convert.viteConfig([]);
	assert.ok(config.includes("import { TAGS } from './heads.ts';"));
	assert.ok(config.includes("{ name: 'markless-migrate:head-assets', setup: headAssets }"));
});
