// GET /resources/images: the original's image optimizer route (openimg on sharp), reading stored images through
// signed storage requests, and files from public/ for `src`.
import { getImgResponse } from 'openimg/node';
import { getDomainUrl } from './http.ts';
import { getSignedGetRequestInfo } from './storage.ts';

export async function imagesRoute(request: Request) {
	const url = new URL(request.url);
	const searchParams = url.searchParams;
	const headers = new Headers();
	headers.set('Cache-Control', 'public, max-age=31536000, immutable');
	const objectKey = searchParams.get('objectKey');
	return getImgResponse(request, {
		headers,
		allowlistedOrigins: [getDomainUrl(request), process.env.AWS_ENDPOINT_URL_S3].filter(Boolean) as string[],
		cacheFolder: process.env.IMAGE_CACHE_DIR ?? './.cache/openimg',
		getImgSource: () => {
			if (objectKey) {
				const { url: signedUrl, headers: signedHeaders } = getSignedGetRequestInfo(objectKey);
				return { type: 'fetch', url: signedUrl, headers: signedHeaders };
			}
			const src = searchParams.get('src');
			if (!src) throw new Response('src query parameter is required', { status: 400 });
			if (URL.canParse(src)) return { type: 'fetch', url: src };
			return { type: 'fs', path: (process.env.PUBLIC_DIR ?? './public') + src };
		},
	});
}
