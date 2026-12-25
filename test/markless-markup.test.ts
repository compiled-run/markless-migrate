import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PROTOCOL_LOCATOR_PATHS_ATTRIBUTE } from '@markless/serializer/protocol';
import { chromium, type Browser, type Page } from 'playwright';
import { MARKLESS_MARKUP } from '../src/check/markless-markup.ts';
import { compareSnaps, snapshotPage } from '../src/check/nav-parity.ts';

let browser: Browser;
let page: Page;
before(async () => {
	browser = await chromium.launch();
	page = await browser.newPage();
});
after(() => browser?.close());

const ANNOUNCE = `const host = document.createElement('markless-route-announcer'); host.style.cssText = 'position:absolute'; const region = document.createElement('div'); region.setAttribute('aria-live', 'assertive'); region.setAttribute('role', 'alert'); region.textContent = 'Docs'; host.attachShadow({ mode: 'open' }).append(region); document.body.append(host);`;
const at = async (body: string, script = '') => {
	await page.unrouteAll();
	await page.route('http://app.test/docs/', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="en"><head><title>Docs</title></head>${body}</html>` }));
	await page.goto('http://app.test/docs/');
	if (script) await page.evaluate(script);
	return page.evaluate(snapshotPage, { targets: [], props: [], own: MARKLESS_MARKUP });
};
const fresh = () => at('<body data-async-container data-markless-paths="1"><main><p>Hi</p></main></body>');
const checks = async (reached: Awaited<ReturnType<typeof at>>) => compareSnaps('/docs/', 'in place', await fresh(), reached).map((f) => f.check);

test('the names are the ones the published packages write', () => {
	assert.equal(MARKLESS_MARKUP.paths, PROTOCOL_LOCATOR_PATHS_ATTRIBUTE);
	const dist = dirname(fileURLToPath(import.meta.resolve('@markless/router-latest')));
	const shipped = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(dist, f), 'utf8')).join('\n');
	assert.match(shipped, new RegExp(`createElement\\(["'\`]${MARKLESS_MARKUP.announcer}["'\`]\\)`));
	assert.ok(shipped.includes(MARKLESS_MARKUP.container));
});

test("Markless's own announcer and paths are no difference", async () => {
	assert.deepEqual(await checks(await at('<body data-async-container data-markless-paths="2"><main><p>Hi</p></main></body>', ANNOUNCE)), []);
});

test("an author's change beside them is still caught", async () => {
	assert.deepEqual(await checks(await at('<body data-async-container data-markless-paths="2" data-theme="dark"><main><p>Hi</p></main></body>', ANNOUNCE)), ['in place: <body> attributes']);
	assert.deepEqual(await checks(await at('<body data-async-container data-markless-paths="2"><main><p>Bye</p></main></body>', ANNOUNCE)), ['in place: DOM']);
	assert.deepEqual(await checks(await at('<body data-async-container data-markless-paths="2"><main><p>Hi</p></main></body>', `${ANNOUNCE} document.body.append(document.createElement('aside'));`)), ['in place: DOM']);
});

test('what only looks like them is still caught', async () => {
	const own = (inner: string, body = '<body data-async-container data-markless-paths="2">') => `${body}<main><p>Hi</p>${inner}</main></body>`;
	assert.deepEqual(await checks(await at(own('<p data-markless-paths="2">x</p>'))), ['in place: DOM']);
	assert.deepEqual(await checks(await at(own('', '<body data-async-container data-markless-paths="2" data-markless-paths-of="x">'))), ['in place: <body> attributes']);
	assert.deepEqual(await checks(await at('<body data-async-container data-markless-paths="2"><main><p>Hi</p></main><markless-route-announcer style="position: absolute">Sale</markless-route-announcer></body>')), ['in place: DOM']);
	assert.deepEqual(await checks(await at('<body data-async-container data-markless-paths="2"><main><p>Hi</p></main><next-route-announcer></next-route-announcer></body>')), ['in place: DOM']);
	const link = '<body data-async-container data-markless-paths="2"><main><p>Hi</p></main><a href="/x" data-markless-router-prefetch="none">x</a></body>';
	assert.deepEqual(await checks(await at(link)), ['in place: DOM']);
});
