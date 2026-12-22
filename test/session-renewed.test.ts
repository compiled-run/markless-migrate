// An app whose session ends while a check runs: a page opened after that is still signed in, as the role is signed in again.
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, openPage, type StorageState } from '../src/check/browser.ts';
import { lastSession, renewable, sessionNow } from '../src/check/session.ts';
import { VIEWPORTS } from '../src/check/types.ts';

const LASTS = 600;
let browser: Browser;
let server: Server;
let signedIn = 0;
const until = new Map<string, number>();
const origin = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const signIn = async (): Promise<StorageState> => {
	const id = `s${++signedIn}`;
	until.set(id, Date.now() + LASTS);
	return { cookies: [{ name: 'session', value: id, domain: '127.0.0.1', path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' }], origins: [] };
};

before(async () => {
	browser = await chromium.launch();
	server = createServer((req, res) => {
		const id = /session=(\w+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
		res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>x</title><h1>${(until.get(id) ?? 0) > Date.now() ? 'Companies' : 'Sign in'}</h1>`);
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
});
after(async () => {
	await browser?.close();
	server.close();
});

const heading = async (storageState: StorageState) => {
	const { context, page } = await openPage(browser, { ...defaultEnv(origin()), storageState }, VIEWPORTS[0]!);
	try {
		await page.goto(origin());
		return await page.textContent('h1');
	} finally {
		await context.close();
	}
};
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

test('a page opened after the session has ended is signed in again; one with a sign-in of its own is left alone', async () => {
	const plain = await signIn();
	const held = renewable(await signIn(), signIn, LASTS / 2);
	assert.equal(await heading(held), 'Companies');
	assert.equal(signedIn, 2, 'a young session is not renewed');
	await wait(LASTS + 100);
	assert.equal(await heading(plain), 'Sign in');
	assert.equal(await heading(held), 'Companies');
	assert.equal(signedIn, 3);
	assert.equal(lastSession(held)!.cookies[0]!.value, 's3');
});

test('pages opened at the same moment share one new sign-in, and one that fails leaves the last and is tried again', async () => {
	let asked = 0;
	let works = false;
	const first = await signIn();
	const next = await signIn();
	const held = renewable(first, async () => { asked++; await wait(20); if (!works) throw new Error('the login page is slow'); return next; }, 0);
	assert.deepEqual(await Promise.all([sessionNow(held), sessionNow(held)]), [first, first]);
	assert.equal(asked, 1);
	works = true;
	assert.equal(await sessionNow(held), next);
	assert.equal(asked, 2);
	assert.equal(await sessionNow(undefined), undefined);
});
