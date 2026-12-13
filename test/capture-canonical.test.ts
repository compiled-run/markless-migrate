// The document convert records: the scripts and resource hints a framework adds to its head as its code loads are in the
// order of their addresses, so two loads that answered in another order record the same document.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { canonicalDocument } from '../src/convert/capture.ts';

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser.close());

const head = (order: string[]) => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/b.css">${order.join('')}<link rel="stylesheet" href="/a.css"><script>window.inline = 1</script></head><body><p>x</p></body></html>`;
const loaders = ['<script src="/c.js"></script>', '<link rel="preload" href="/a.woff2" as="font">', '<script src="/b.js"></script>'];

test('two loads whose chunks answered in another order record the same document; stylesheets and inline scripts keep their places', async () => {
	const page = await browser.newPage();
	try {
		const read = async (order: string[]) => {
			await page.setContent(head(order));
			return page.evaluate(canonicalDocument);
		};
		const one = await read(loaders);
		const two = await read([...loaders].reverse());
		assert.equal(one, two);
		// The recorded document read back as a document, not scanned as text.
		const parts = (html: string) =>
			page.evaluate((html) => [...new DOMParser().parseFromString(html, 'text/html').head.children].map((el) => el.getAttribute('src') ?? el.getAttribute('href') ?? el.localName + (el.textContent ? ` ${el.textContent}` : '')), html);
		assert.deepEqual(await parts(one), ['meta', '/b.css', '/a.woff2', '/b.js', '/c.js', '/a.css', 'script window.inline = 1'], 'the loaders in address order, in the places loaders held; each stylesheet and the inline script where it was');
		assert.deepEqual(await page.evaluate(() => [...document.head.children].map((el) => el.getAttribute('src') ?? el.getAttribute('href') ?? el.localName)), ['meta', '/b.css', '/b.js', '/a.woff2', '/c.js', '/a.css', 'script'], 'the live page (the second load, its loaders reversed) is left as it was');
	} finally {
		await page.close();
	}
});

test("a framework's comment on either side of an element records the same document, and the live page keeps its comments", async () => {
	const page = await browser.newPage();
	try {
		const read = async (body: string) => {
			await page.setContent(`<!doctype html><html><head></head><body><div><!--$--><!--/$-->${body}</div></body></html>`);
			return page.evaluate(canonicalDocument);
		};
		// Two loads of / from nothing: React's boundary marker before the link, then after it (record-twice, run 48938512625).
		const one = await read('<!--$--><a href="/x">Open</a><button>Search</button>');
		const two = await read('<a href="/x">Open</a><!--$--><button>Search</button>');
		assert.equal(one, two);
		assert.deepEqual(await page.evaluate((html) => [...new DOMParser().parseFromString(html, 'text/html').body.firstElementChild!.childNodes].map((n) => n.nodeName), one), ['A', 'BUTTON'], 'the elements, in their order, and no comment');
		assert.equal(await page.evaluate(() => document.body.firstElementChild!.childNodes.length), 5, 'the live page still holds its three comments');
	} finally {
		await page.close();
	}
});

test("a recorder's mark written before or after the page gave the element its first style records the same document", async () => {
	const page = await browser.newPage();
	try {
		// recharts' measuring span: the late-font mark (data-mm-lf) went on before its style on one load of
		// /examples/dashboard and after it on the other (reuse audit, run 49036467520).
		const read = async (markFirst: boolean) => {
			await page.setContent('<!doctype html><html><head></head><body><span id="m" aria-hidden="true">Jun 23</span></body></html>');
			await page.evaluate((markFirst) => {
				const span = document.getElementById('m')!;
				const mark = () => span.setAttribute('data-mm-lf', 'f0 f1');
				const style = () => span.setAttribute('style', 'position: absolute; top: -20000px;');
				if (markFirst) (mark(), style());
				else (style(), mark());
			}, markFirst);
			return page.evaluate(canonicalDocument);
		};
		const one = await read(true);
		assert.deepEqual(await page.evaluate(() => [...document.getElementById('m')!.attributes].map((a) => a.name)), ['id', 'aria-hidden', 'data-mm-lf', 'style'], 'the live page is left as it was');
		const two = await read(false);
		assert.equal(one, two);
		assert.deepEqual(await page.evaluate((html) => [...new DOMParser().parseFromString(html, 'text/html').getElementById('m')!.attributes].map((a) => a.name), one), ['id', 'aria-hidden', 'style', 'data-mm-lf'], "the page's attributes in its order, the mark after them");
	} finally {
		await page.close();
	}
});
