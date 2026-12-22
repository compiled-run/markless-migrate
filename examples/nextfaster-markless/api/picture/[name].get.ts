import type { EndpointHttpContext } from '@markless/router';
import { PICTURE_WIDTHS } from '../../lib/pictures.ts';
import { resized } from '../../server/pictures.ts';

export default async function picture({ params, url }: EndpointHttpContext<{ name: string }>) {
	const width = Number(url.searchParams.get('w'));
	const found = PICTURE_WIDTHS.includes(width) ? await resized(params.name, width) : null;
	if (!found) return new Response('No such picture', { status: 404 });
	return new Response(new Uint8Array(found), {
		headers: {
			'content-type': 'image/webp',
			'cache-control': 'public, max-age=31536000, immutable',
		},
	});
}
