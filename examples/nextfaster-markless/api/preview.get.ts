import type { EndpointHttpContext } from '@markless/router';
import { preview } from '../server/preview.ts';

export default async function previewPicture({ url }: EndpointHttpContext) {
	const picture = await preview(url.searchParams.get('of') ?? '');
	if (!picture) return new Response('No such page', { status: 404 });
	return new Response(new Uint8Array(picture), {
		headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=7200' },
	});
}
