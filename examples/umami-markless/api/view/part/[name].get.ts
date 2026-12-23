import type { EndpointHttpContext } from '@markless/router';
import { AskError } from '../../../server/ask.ts';
import { PARTS } from '../../../server/parts.ts';
import { sectionOf } from '../../../server/section.ts';

/** One part of a page about a site, ready to show (server/parts.ts). */
export default async function part({ request, params }: EndpointHttpContext<{ name: string }>) {
	const { website = '', path = '', query = '', ...asked } = Object.fromEntries(new URL(request.url).searchParams);
	const load = Object.hasOwn(PARTS, params.name) ? PARTS[params.name as keyof typeof PARTS] : undefined;
	if (!load) return new Response(null, { status: 404 });
	try {
		return Response.json(await load(sectionOf(website, path, query, request.headers.get('x-umami-share-token') ?? undefined), asked));
	} catch (error) {
		if (error instanceof AskError) return Response.json({ error: { message: error.message, status: error.status } }, { status: error.status });
		throw error;
	}
}
