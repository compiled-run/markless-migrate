import type { EndpointHttpContext } from '@markless/router';
import { picturesOf } from '../server/catalogue.ts';

/** For each page asked for, the small pictures it opens with (lib/ahead.ts). */
export default async function picturesOfPages({ url }: EndpointHttpContext) {
	const paths = url.searchParams.getAll('of').slice(0, 100);
	return Response.json(await Promise.all(paths.map(picturesOf)), {
		headers: { 'cache-control': 'public, max-age=3600' },
	});
}
