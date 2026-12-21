import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameworkTransport, requestLine } from '../src/check/browser.ts';
import { pagePath } from '../src/check/journeys.ts';

// React Router 7's single fetch asks for a page's loader data at `<page>.data` (the root's at `/_root.data`), and posts a
// form to its page's `.data` address.
const APP = 'http://127.0.0.1:3000';
const form = 'application/x-www-form-urlencoded';
const request = (method: string) => ({ headers: () => ({}), method: () => method });

test("React Router's GET <page>.data is framework transport; its form posts and an app's own reads are not", () => {
	assert.equal(frameworkTransport(request('GET'), new URL(`${APP}/orders.data`)), true);
	assert.equal(frameworkTransport(request('GET'), new URL(`${APP}/orders.data?page=2&_routes=routes%2Forders`)), true);
	assert.equal(frameworkTransport(request('GET'), new URL(`${APP}/_root.data`)), true);
	assert.equal(frameworkTransport(request('POST'), new URL(`${APP}/orders.data`)), false, 'what a form sends is the page\'s own');
	assert.equal(frameworkTransport(request('GET'), new URL(`${APP}/api/data`)), false);
	assert.equal(frameworkTransport(request('GET'), new URL(`${APP}/export.data.json`)), false);
});

test('a React Router form post reads as a plain post of the same fields to the page', () => {
	const line = (path: string) => requestLine('POST', new URL(`${APP}${path}`), APP, 'email=a%40b.c', form);
	assert.equal(line('/signup.data'), line('/signup'));
	assert.equal(line('/signup.data?_routes=routes%2Fsignup'), line('/signup'));
	assert.equal(line('/_root.data'), line('/'));
	assert.notEqual(line('/signup.data'), line('/login'));
	assert.match(requestLine('POST', new URL('https://pay.example/charge.data'), APP, 'a=1', form), /charge\.data/, "another site's address is its own");
});

test("a fetched .data address counts for the page it is", () => {
	assert.equal(pagePath(new URL(`${APP}/orders.data?page=2&_routes=routes%2Forders`)), '/orders?page=2');
	assert.equal(pagePath(new URL(`${APP}/_root.data`)), '/');
});
