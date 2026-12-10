// Secret keys a page generates, seeded for convert's captures: what convert writes from a capture is the same on every run.
import { chromium as playwrightChromium, type Browser, type BrowserContext } from 'playwright';
import { freezePage } from '../check/freeze.ts';

/**
 * In the page: a secret key it generates (an AES or HMAC key, such as a share link's key) is made from a seeded stream of
 * its own and imported, so it is the same on every load with this seed and the bytes `crypto.getRandomValues` draws after
 * it are not shifted. Key pairs cannot be made from bytes here and stay the browser's own.
 */
export function seedSecretKeys(seed: number): void {
	const subtle = globalThis.crypto?.subtle as SubtleCrypto | undefined;
	if (!subtle) return;
	const proto = Object.getPrototypeOf(subtle) as SubtleCrypto;
	const generate = proto.generateKey;
	// mulberry32, as freezePage's streams, from a seed of its own.
	let a = (seed ^ 0x85ebca6b) >>> 0;
	const next = () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	// HMAC's default key length is its hash's block size.
	const hmacBits = (hash: unknown) => (['SHA-384', 'SHA-512'].includes(String(typeof hash === 'string' ? hash : (hash as { name?: unknown } | undefined)?.name).toUpperCase()) ? 1024 : 512);
	const secretBits = (algorithm: AlgorithmIdentifier | AesKeyGenParams | HmacKeyGenParams): number | undefined => {
		if (typeof algorithm === 'string') return undefined;
		const name = algorithm.name.toUpperCase();
		if (['AES-CTR', 'AES-CBC', 'AES-GCM', 'AES-KW'].includes(name)) return (algorithm as AesKeyGenParams).length;
		if (name === 'HMAC') return (algorithm as HmacKeyGenParams).length ?? hmacBits((algorithm as HmacKeyGenParams).hash);
		return undefined;
	};
	Object.defineProperty(proto, 'generateKey', {
		value: function (this: SubtleCrypto, algorithm: AlgorithmIdentifier, extractable: boolean, usages: KeyUsage[]) {
			const bits = secretBits(algorithm);
			if (!bits || bits % 8) return generate.call(this, algorithm, extractable, usages);
			const raw = new Uint8Array(bits / 8);
			for (let i = 0; i < raw.length; i++) raw[i] = Math.floor(next() * 256);
			return this.importKey('raw', raw, algorithm, extractable, usages);
		},
		writable: true,
		configurable: true,
	});
}

/** Every context of `browser` that freezes its pages seeds the secret keys they generate too, with the freeze's own seed. */
export function withSeededKeys(browser: Browser): Browser {
	const open = browser.newContext.bind(browser);
	browser.newContext = async (...args: Parameters<Browser['newContext']>): Promise<BrowserContext> => {
		const context = await open(...args);
		const add = context.addInitScript.bind(context);
		context.addInitScript = (async (...args: Parameters<BrowserContext['addInitScript']>) => {
			const added = await add(...args);
			if (args[0] === freezePage) await add(seedSecretKeys, (args[1] as { seed: number }).seed);
			return added;
		}) as BrowserContext['addInitScript'];
		return context;
	};
	return browser;
}

/** Playwright's Chromium, whose launched browsers seed the secret keys their frozen pages generate: the browser convert captures with. */
export const chromium = {
	launch: async (...args: Parameters<typeof playwrightChromium.launch>): Promise<Browser> => withSeededKeys(await playwrightChromium.launch(...args)),
};
