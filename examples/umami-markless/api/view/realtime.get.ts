import type { EndpointHttpContext } from '@markless/router';
import { loadRealtime } from '../../server/pages/realtime.ts';
import { AskError } from '../../server/ask.ts';

/** The last half hour of a site, for the live view's next look. */
export default async function realtime({ request }: EndpointHttpContext) {
	const asked = new URL(request.url).searchParams;
	try {
		return Response.json(await loadRealtime(asked.get('website') ?? '', asked.get('domain') ?? '', request.headers.get('x-umami-share-token') ?? undefined));
	} catch (error) {
		if (error instanceof AskError) return Response.json({ error: { message: error.message, status: error.status } }, { status: error.status });
		throw error;
	}
}
