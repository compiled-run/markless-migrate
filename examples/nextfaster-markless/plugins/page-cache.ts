import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { LRUCache } from 'lru-cache';
import { definePlugin } from 'nitro';
import type { Middleware } from 'nitro/h3';

const compress = {
	br: (body: Buffer) =>
		promisify(brotliCompress)(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }),
	gzip: (body: Buffer) => promisify(gzip)(body),
};

/**
 * Works around two gaps between Markless and Nitro's page cache (the cache rules in vite.config.ts):
 *
 * nextfaster-LOG finding 2: a page and the part of it that Markless fetches to move there in place
 * (/_markless/fragment/<page>) have one key, so whichever is asked for first answers both. The rules vary on a header that
 * every request gets here.
 *
 * Finding 3: a cached page is answered before Markless's compression runs, so it went out at its full size. This runs
 * outside the cache, and compresses each version of a page once.
 */
export default definePlugin((nitroApp) => {
	nitroApp.hooks.hook('request', ({ req }) => {
		const part = new URL(req.url).pathname.startsWith('/_markless/fragment/')
			? 'fragment'
			: 'page';
		req.headers.set('x-page-part', part);
	});

	const compressed = new LRUCache<string, Promise<Buffer>>({ max: 500 });
	const compressCached: Middleware = async (event, next) => {
		// Read first: the cache replaces the request with one that has no such header.
		const accepted = event.req.headers.get('accept-encoding') ?? '';
		const response = await next();
		if (!(response instanceof Response) || !response.body) return response;
		const { headers } = response;
		const etag = headers.get('etag');
		if (
			!etag ||
			headers.has('content-encoding') ||
			!headers.get('content-type')?.startsWith('text/html')
		)
			return response;
		const encoding = /\bbr\b/.test(accepted)
			? 'br'
			: /\bgzip\b/.test(accepted)
				? 'gzip'
				: undefined;
		const sent = new Headers(headers);
		sent.set('vary', 'accept-encoding');
		if (!encoding)
			return new Response(response.body, { status: response.status, headers: sent });
		const key = `${encoding} ${etag}`;
		let body = compressed.get(key);
		if (body) await response.body.cancel();
		else {
			body = response.arrayBuffer().then((whole) => compress[encoding](Buffer.from(whole)));
			compressed.set(key, body);
			body.catch(() => compressed.delete(key));
		}
		const small = await body;
		sent.set('content-encoding', encoding);
		sent.set('content-length', String(small.length));
		return new Response(new Uint8Array(small), { status: response.status, headers: sent });
	};
	// Before the middleware that applies the cache rules; Nitro has no public way to say so.
	nitroApp.h3?.['~middleware'].unshift(compressCached);
});
