import type { EndpointHttpContext } from '@markless/router';
import { search } from '../server/catalogue.ts';

/** The original keeps a search for ten minutes, in shared caches too: it holds products only. */
export default async function find({ url }: EndpointHttpContext) {
	const asked = (url.searchParams.get('q') ?? '').slice(0, 200);
	return Response.json(asked ? await search(asked) : [], {
		headers: { 'cache-control': 'public, max-age=600' },
	});
}
