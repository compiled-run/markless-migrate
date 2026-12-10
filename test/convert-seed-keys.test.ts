import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, openPage, type SideEnv } from '../src/check/browser.ts';
import { DEFAULT_FREEZE } from '../src/check/freeze.ts';
import { VIEWPORTS } from '../src/check/types.ts';
import { chromium as convertChromium } from '../src/convert/seed-keys.ts';

let seeded: Browser;
let plain: Browser;
before(async () => {
	// The browser convert launches (src/convert/index.ts imports its chromium from seed-keys.ts).
	seeded = await convertChromium.launch();
	plain = await chromium.launch();
});
after(async () => {
	await seeded?.close();
	await plain?.close();
});

async function keys(browser: Browser, over: Partial<SideEnv> = {}) {
	const { context, page } = await openPage(browser, defaultEnv('http://127.0.0.1:1', over), VIEWPORTS[0]!);
	try {
		await page.route('http://127.0.0.1:1/', (route) => route.fulfill({ body: '<p>x</p>', contentType: 'text/html' }));
		await page.goto('http://127.0.0.1:1/');
		return await page.evaluate(async () => {
			const jwk = async (key: CryptoKey) => (await crypto.subtle.exportKey('jwk', key)).k;
			const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 128 }, true, ['encrypt', 'decrypt']);
			const hmac = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, true, ['sign']);
			const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
			const iv = new Uint8Array(12);
			const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode('scene'));
			return {
				aes: await jwk(aes),
				usages: aes.usages,
				hmac: await jwk(hmac),
				hmacBits: (hmac.algorithm as HmacKeyAlgorithm).length,
				pair: `${pair.publicKey.type}/${pair.privateKey.type}`,
				opened: new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, sealed)),
				bytes: [...crypto.getRandomValues(new Uint8Array(4))],
			};
		});
	} finally {
		await context.close();
	}
}

test("a secret key a captured page generates (AES, HMAC) is the same on every load with the freeze's seed, works, and leaves key pairs and the bytes drawn after it as they were", async () => {
	const [a, b, other, base] = [await keys(seeded), await keys(seeded), await keys(seeded, { freeze: { ...DEFAULT_FREEZE, seed: DEFAULT_FREEZE.seed + 1 } }), await keys(plain)];
	assert.equal(a.aes, b.aes);
	assert.equal(a.hmac, b.hmac);
	assert.equal(a.aes!.length, 22, 'a 128-bit key');
	assert.equal(a.hmacBits, 512, "HMAC's default length is its hash's block size");
	assert.deepEqual(a.usages, ['encrypt', 'decrypt']);
	assert.equal(a.opened, 'scene');
	assert.equal(a.pair, 'public/private');
	assert.notEqual(other.aes, a.aes, 'another seed (a load at another moment) makes another key');
	assert.deepEqual(a.bytes, base.bytes, 'keys come from their own stream: the bytes drawn after one are those a page without seeded keys draws');
	assert.notEqual(base.aes, (await keys(plain)).aes, "a browser convert did not wrap keeps the browser's random keys");
});

test('a page that is not frozen keeps random keys under the wrapped browser', async () => {
	const [a, b] = [await keys(seeded, { freeze: false }), await keys(seeded, { freeze: false })];
	assert.notEqual(a.aes, b.aes);
});
