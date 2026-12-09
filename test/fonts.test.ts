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

test("a family split by unicode-range is told by the face that holds the element's text, whatever order the page lists its faces in", async () => {
	const { createServer } = await import('node:http');
	const { readFile } = await import('node:fs/promises');
	const font = await readFile(new URL('../examples/ag-grid-markless/public/fonts/roboto-latin-wght-normal.woff2', import.meta.url));
	const face = (file: string, range: string) => `@font-face{font-family:Split;font-weight:400;src:url(/${file}.woff2) format("woff2");unicode-range:${range}}`;
	const punctuation = face('punct', 'U+2000-2001, U+2004-2008, U+200A, U+23B8-23BD, U+2500-259F');
	const html = (faces: string[]) => `<!doctype html><style>${faces.join('')}</style><p id="t" style="font-family:Split,serif">Copy</p>`;
	let page = '';
	const server = createServer((req, res) => (req.url?.endsWith('.woff2') ? res.writeHead(200, { 'content-type': 'font/woff2' }).end(font) : res.writeHead(200, { 'content-type': 'text/html' }).end(page)));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	const hashes = new Map([[`${origin}/punct.woff2`, '1111111111111111'], [`${origin}/latin.woff2`, '2222222222222222'], [`${origin}/other.woff2`, '3333333333333333']]);
	const fontOf = async (faces: string[]) => {
		page = html(faces);
		const tab = await browser.newPage();
		try {
			await tab.goto(`${origin}/`);
			// Both files load, so both count as downloaded, as on a page whose punctuation face another element needs.
			await tab.evaluate(async () => {
				await document.fonts.load('400 16px Split', 'Copy');
				await document.fonts.load('400 16px Split', '─');
				(window as unknown as { __mmElements: Element[] }).__mmElements = [document.getElementById('t')!];
			});
			const [el] = await renderedFonts(tab, [{ text: 'Copy' } as unknown as ElementSnapshot], hashes);
			return el!.font ?? '';
		} finally {
			await tab.close();
		}
	};
	try {
		const latinFirst = await fontOf([face('latin', 'U+0-FF, U+131'), punctuation]);
		assert.match(latinFirst, /\(sha256 222222222222\)/);
		assert.equal(await fontOf([punctuation, face('latin', 'U+0-FF, U+131')]), latinFirst, 'the punctuation face listed first does not draw "Copy"');
		// A real difference stays one: the Latin text drawn from another file.
		assert.match(await fontOf([punctuation, face('other', 'U+0-FF, U+131')]), /\(sha256 333333333333\)/);
	} finally {
		server.close();
	}
});

test('unicode-range descriptors read as the code points they name', async () => {
	const { coverage, unicodeRanges } = await import('../src/check/fonts.ts');
	assert.deepEqual(unicodeRanges('U+0-FF, U+131, u+4??'), [[0, 0xff], [0x131, 0x131], [0x400, 0x4ff]]);
	assert.deepEqual(unicodeRanges(''), []);
	assert.equal(coverage('Copy it', 'U+0-FF'), 6);
	assert.equal(coverage('Copy', 'U+2000-206F'), 0);
	assert.equal(coverage('Copy', ''), 4, 'a face with no range holds every character');
});
