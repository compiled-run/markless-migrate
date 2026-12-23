import type { EndpointHttpContext } from '@markless/router';
import { loadValues } from '../../server/pages/values.ts';
import { AskError } from '../../server/ask.ts';

/** What a filter form offers for one field, property, segment or cohort. */
export default async function values({ request }: EndpointHttpContext) {
	try {
		return Response.json(await loadValues(new URL(request.url).searchParams, request.headers.get('x-umami-share-token') ?? undefined));
	} catch (error) {
		if (error instanceof AskError) return Response.json({ error: { message: error.message, status: error.status } }, { status: error.status });
		throw error;
	}
}
