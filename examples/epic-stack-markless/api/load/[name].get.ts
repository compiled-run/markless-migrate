import type { EndpointHttpContext } from '@markless/router';
import { runLoader, type LoaderName } from '../../server/loaders.ts';

export default async function loadData({ params, request, url }: EndpointHttpContext<{ name: string }>) {
	const pageUrl = new URL(url.searchParams.get('url') ?? '/', url.origin).href;
	const pageParams = JSON.parse(url.searchParams.get('params') ?? '{}') as Record<string, string>;
	const loaded = await runLoader(params.name as LoaderName, request, pageUrl, pageParams);
	const headers = new Headers({ 'cache-control': 'no-store' });
	for (const cookie of loaded.cookies) headers.append('set-cookie', cookie);
	return Response.json(loaded, { headers });
}
