import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { renderedFonts } from '../src/check/fonts.ts';
import type { ElementSnapshot } from '../src/check/types.ts';

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser?.close());

test('each element gets the font of its own node, whatever order the snapshot lists them in', async () => {
	const page = await browser.newPage();
	try {
		await page.setContent('<p id="serif" style="font-family:serif">serif text</p><p id="mono" style="font-family:monospace">mono text</p>');
		const fontsOf = async (order: string[]) => {
			await page.evaluate((ids) => {
				(window as unknown as { __mmElements: Element[] }).__mmElements = ids.map((id) => document.getElementById(id)!);
			}, order);
			const snapshots = order.map((id) => ({ text: id }) as unknown as ElementSnapshot);
			return (await renderedFonts(page, snapshots, new Map())).map((el) => el.font);
		};
		const [serif, mono] = await fontsOf(['serif', 'mono']);
		assert.notEqual(serif, mono);
		assert.deepEqual(await fontsOf(['mono', 'serif']), [mono, serif]);
	} finally {
		await page.close();
	}
});

test('a face a page adds from script (new FontFace and document.fonts.add) is told by its file, as a stylesheet face is', async () => {
	const { createServer } = await import('node:http');
	const { readFile } = await import('node:fs/promises');
	const { trackFontFaces } = await import('../src/check/fonts.ts');
	const font = await readFile(new URL('../examples/ag-grid-markless/public/fonts/roboto-latin-ext-wght-normal.woff2', import.meta.url));
	const html = `<!doctype html><p id="t" style="font-family:Scripted,serif">scripted text</p><script>
const face = new FontFace('Scripted', 'url(/f.woff2)', { weight: '400' }); document.fonts.add(face); face.load();</script>`;
	const server = createServer((req, res) => (req.url === '/f.woff2' ? res.writeHead(200, { 'content-type': 'font/woff2' }).end(font) : res.writeHead(200, { 'content-type': 'text/html' }).end(html)));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	const context = await browser.newContext();
	try {
		await context.addInitScript(trackFontFaces);
		const page = await context.newPage();
		await page.goto(`${origin}/`);
		await page.evaluate(() => document.fonts.ready);
		await page.evaluate(() => {
			(window as unknown as { __mmElements: Element[] }).__mmElements = [document.getElementById('t')!];
		});
		const [el] = await renderedFonts(page, [{ text: 'scripted text' } as unknown as ElementSnapshot], new Map([[`${origin}/f.woff2`, 'abcdef0123456789']]));
		// The platform names the face by the file's own family (the file is Roboto's), so the file is what tells it.
		assert.match(el!.font ?? '', /web font \S+ \(sha256 abcdef012345\)/);
	} finally {
		await context.close();
		server.close();
	}
});
