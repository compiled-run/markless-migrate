// A web font the page's script registers (FontFace + document.fonts.add): declared in the port's CSS when a first screen draws it, its preload moved to idle when none does.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { capturePage } from '../src/convert/capture.ts';
import { convert } from '../src/convert/index.ts';

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Board</title>
<link rel="preload" href="/hand.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/note.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css">
<script>
const hand = new FontFace('Hand', 'url(/hand.woff2) format("woff2")', { unicodeRange: 'U+0000-00FF', display: 'swap' });
const note = new FontFace('Note', 'url(/note.woff2) format("woff2")');
const binary = new FontFace('Binary', new ArrayBuffer(8));
if (!(hand instanceof FontFace)) throw new Error('not a FontFace');
document.fonts.add(hand);
document.fonts.add(note);
document.fonts.add(binary);
</script>
</head><body><main><h1 class="welcome">Welcome</h1><div style="height:3000px"></div><p class="note">Far below</p></main></body></html>`;
const PLAIN = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Plain</title>
<link rel="preload" href="/hand.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css">
</head><body><main><h1 class="welcome">Welcome</h1></main></body></html>`;
const CSS = `body{margin:0;font-family:sans-serif}.welcome{font-family:Hand,Other,sans-serif}.note{font-family:Note,serif}.binary{font-family:Binary}`;

test("a font the page's script registers is declared in the port's CSS when a first screen draws it and keeps its preload; one only text below the fold draws is not declared and its preload waits for idle; a page without script fonts is unchanged", async () => {
	const server = createServer((req, res) => {
		if (req.url === '/') return void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE);
		if (req.url === '/plain') return void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PLAIN);
		if (req.url === '/site.css') return void res.writeHead(200, { 'content-type': 'text/css' }).end(CSS);
		if (req.url?.endsWith('.woff2')) return void res.writeHead(200, { 'content-type': 'font/woff2' }).end(Buffer.alloc(64));
		res.writeHead(404).end();
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'script-fonts-'));
	const app = await mkdtemp(join(tmpdir(), 'script-fonts-app-'));
	const browser = await chromium.launch();
	try {
		const captured = await capturePage(browser, origin, '/', dir);
		assert.deepEqual(captured.scriptFonts, [{ family: 'Hand', src: `url("${origin}/hand.woff2") format("woff2")`, descriptors: { unicodeRange: 'U+0000-00FF', display: 'swap' } }], 'only the first-screen face is recorded, the binary one never');
		assert.deepEqual(captured.offscreenFontPreloads, [`${origin}/note.woff2`]);
		assert.equal(captured.lateFonts, undefined, "the page's script adds its own faces: none is added late by the port");
		const plain = await capturePage(browser, origin, '/plain', dir);
		assert.equal(plain.scriptFonts, undefined);
		assert.equal(plain.offscreenFontPreloads, undefined, 'a preload no face names is left as it was');

		await mkdir(join(app, '.migrate'), { recursive: true });
		await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }, { route: '/plain', status: 200 }] }));
		await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'script-fonts', private: true, type: 'module', dependencies: {} }));
		await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
		await convert({ old: origin, app, only: ['/', '/plain'], reveal: false });
		const heads = await readFile(join(app, 'heads.ts'), 'utf8');
		const tags = JSON.parse(heads.match(/export const TAGS: readonly HeadTag\[\] = (.*);\n/)![1]!) as { tag: string; attrs: Record<string, string>; text?: string }[];
		const routes = JSON.parse(heads.match(/export const ROUTES: [^=]+= (.*);\n/)![1]!) as Record<string, { tags: number[] }>;
		const of = (route: string) => routes[route]!.tags.map((i) => tags[i]!);
		const fontPreloadsOf = (route: string) => of(route).filter((t) => t.tag === 'link' && t.attrs.as === 'font').map((t) => t.attrs.href);
		const cssOf = async (route: string) => (await Promise.all(of(route).filter((t) => t.tag === 'link' && t.attrs.rel === 'stylesheet').map((t) => readFile(join(app, 'public', t.attrs.href!), 'utf8')))).join('\n');

		const css = await cssOf('/');
		assert.ok(css.includes('@font-face{font-family:"Hand";src:url("/hand.woff2") format("woff2");unicode-range:U+0000-00FF;font-display:swap}'), css);
		assert.ok(!css.includes('"Note"') && !css.includes('Binary"'), css);
		assert.deepEqual(fontPreloadsOf('/'), ['/hand.woff2'], 'the first-screen face keeps its preload; the other is dropped from the head');
		const idle = of('/').find((t) => t.tag === 'script' && t.attrs['data-mm-late-fonts'] !== undefined);
		assert.deepEqual(JSON.parse(idle?.text ?? '[]'), [{ href: '/note.woff2' }], 'the dropped preload is fetched at idle');

		assert.ok(!(await cssOf('/plain')).includes('@font-face'));
		assert.deepEqual(fontPreloadsOf('/plain'), ['/hand.woff2']);
		assert.equal(of('/plain').find((t) => t.attrs['data-mm-late-fonts'] !== undefined), undefined);
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
		await rm(app, { recursive: true, force: true });
	}
});
