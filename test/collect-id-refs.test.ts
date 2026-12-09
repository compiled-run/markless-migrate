// A style that points at an element by id (a mask, a gradient) is compared by where that element is in the page. Siblings that
// are not displayed (a layout written for another width, hidden by CSS) take no place a visitor sees, so they do not move it;
// pointing at another element still differs.
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { readPage } from '../src/check/collect.ts';

const servers: Server[] = [];
let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(async () => {
	await browser.close();
	for (const s of servers) s.close();
});

const serve = (body: string): Promise<string> =>
	new Promise((done) => {
		const server = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><head><title>Page</title></head><body><main><h1>Page</h1>${body}</main></body></html>`));
		servers.push(server);
		server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
	});

const icon = (use = 'lock') => `<div class="toolbar"><svg width="40" height="40"><defs><mask id="lock"><rect width="40" height="40" fill="white"></rect></mask><mask id="lock-other"><rect width="20" height="20" fill="white"></rect></mask></defs><rect width="40" height="40" fill="red" style="mask: url(#${use})"></rect></svg></div>`;

async function maskOf(body: string): Promise<string> {
	const site = await serve(body);
	const page = await browser.newPage();
	await page.goto(site);
	const read = await readPage(page, { origin: site, full: true });
	await page.close();
	return read.elements.find((e) => e.tag === 'rect' && e.style['mask-image'])!.style['mask-image']!;
}

test('siblings that are not displayed do not move the element a style points at; pointing at another one still differs', async () => {
	const plain = await maskOf(icon());
	assert.match(plain, /url\("#\{/, plain);
	const withHiddenCopies = await maskOf(`<div class="phone" style="display: none"></div><div class="phone-bar" style="display: none"></div>${icon()}`);
	assert.equal(withHiddenCopies, plain, 'two hidden siblings before it');
	assert.notEqual(await maskOf(`<div class="shown"></div>${icon()}`), plain, 'a sibling that shows still counts');
	assert.notEqual(await maskOf(icon('lock-other')), plain, 'pointing at another mask differs');
});
