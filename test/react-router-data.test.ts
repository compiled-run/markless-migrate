import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameworkTransport, requestLine } from '../src/check/browser.ts';
import { compareJourneys } from '../src/check/journeys-compare.ts';
import { pagePath, type Journey, type StepResult } from '../src/check/journeys.ts';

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

test("a page fetched again after a save on one side and its data read by a plain GET on the other are the same reload", () => {
	const save: Journey[] = [{ name: 'press "Save"', steps: [{ action: 'click', target: { role: 'button', name: 'Save', nth: 0 } }] }];
	const step = (more: Partial<StepResult>): StepResult[][] => [[{ url: '/settings', navigated: false, added: [], removed: [], moved: [], requests: ['POST /settings {name}'], announcements: [], errors: [], focus: '', state: [], storage: [], dialogs: [], downloads: [], ...more } as StepResult]];
	const old = step({ paged: true });
	const compare = (o: StepResult[][], n: StepResult[][]) => compareJourneys('/settings', [o, o], save, n);
	assert.deepEqual(compare(old, step({ requests: ['POST /settings {name}', 'GET /api/settings'] })), []);
	assert.equal(compare(old, step({ requests: ['POST /settings {name}', 'POST /audit {name}'] })).length, 1, 'another write is still compared');
	assert.equal(compare(step({}), step({ requests: ['POST /settings {name}', 'GET /api/settings'] })).length, 1, 'a read the original has no reload for is still compared');
	assert.equal(compare(old, step({ paged: true, requests: ['POST /settings {name}', 'GET /api/settings'] })).length, 1, 'with both pages fetched again, an extra read is a difference');
	// The original fetched its page twice (a search sent, then sent again by its typing timer); the port fetched it once and read its data once.
	const two = step({ paged: true, refetched: 1 });
	const read = ['POST /settings {name}', 'GET /api/settings'];
	assert.deepEqual(compare(two, step({ paged: true, requests: read })), []);
	assert.equal(compare(two, step({ paged: true, requests: [...read, 'GET /api/audit'] })).length, 1, 'one more read than the original has reloads for is a difference');
	assert.equal(compare(two, step({ paged: true, refetched: 1, requests: read })).length, 1, 'with as many fetches on both sides, an extra read is a difference');
});
