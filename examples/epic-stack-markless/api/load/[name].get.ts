import type { EndpointHttpContext } from '@markless/router';
import { runLoader, type LoaderName } from '../../server/loaders.ts';

export default async function loadData({ params, request, url }: EndpointHttpContext<{ name: string }>) {
	const pageUrl = new URL(url.searchParams.get('url') ?? '/', url.origin).href;
	const pageParams = JSON.parse(url.searchParams.get('params') ?? '{}') as Record<string, string>;
	// The loaders read the page's own address off the request (where to come back to after signing in).
	const pageRequest = new Request(pageUrl, { headers: request.headers });
	const loaded = await runLoader(params.name as LoaderName, pageRequest, pageUrl, pageParams);
	const headers = new Headers({ 'cache-control': 'no-store' });
	for (const cookie of loaded.cookies) headers.append('set-cookie', cookie);
	return Response.json(loaded, { headers });
}
