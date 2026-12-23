import type { EndpointHttpContext } from '@markless/router';
import { loadNotes } from '../../server/pages/notes.ts';
import { AskError } from '../../server/ask.ts';

/** The notes of a site, for its notes dialog. */
export default async function notes({ request }: EndpointHttpContext) {
	try {
		return Response.json(await loadNotes(new URL(request.url).searchParams, request.headers.get('x-umami-share-token') ?? undefined));
	} catch (error) {
		if (error instanceof AskError) return Response.json({ error: { message: error.message, status: error.status } }, { status: error.status });
		throw error;
	}
}
