import type { EndpointHttpContext } from '@markless/router';
import { loadMetrics } from '../../server/pages/metrics.ts';
import { AskError } from '../../server/ask.ts';

/** The rows of one more list of a page (another tab, or every value of one kind), written as the page writes them. */
export default async function metrics({ request }: EndpointHttpContext) {
	try {
		return Response.json(await loadMetrics(new URL(request.url).searchParams, request.headers.get('x-umami-share-token') ?? undefined));
	} catch (error) {
		if (error instanceof AskError) return Response.json({ error: { message: error.message, status: error.status } }, { status: error.status });
		throw error;
	}
}
