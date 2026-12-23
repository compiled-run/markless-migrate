import type { MiddlewareHttpContext } from '@markless/router';
import * as batch from '@/app/api/batch/route';
import * as record from '@/app/api/record/route';
import * as send from '@/app/api/send/route';
import * as link from '@/app/collect/q/[slug]/route';
import * as pixel from '@/app/collect/p/[slug]/route';
import * as mcp from '@/app/mcp/route';

type Handlers = Record<string, unknown>;

/**
 * WORKAROUND: the addresses other sites' pages write to. The tracker posts to /api/send from every tracked site, and an
 * api/ file answers 403 to any write a browser sends from another site, with no way to allow one (LOG: finding 1).
 * Each of these takes no cookie, so a write from another site can do nothing for a signed-in visitor.
 */
const collected: Record<string, Handlers> = { '/api/send': send, '/api/batch': batch, '/api/record': record };

/** Answers outside /api/ that are not pages, which have no file of their own either (LOG: finding 3). */
const bySlug: Record<string, Handlers> = { q: link, p: pixel };

export default async function collect({ request, response, url }: MiddlewareHttpContext) {
	const path = url.pathname.replace(/\/$/, '');
	const slug = path.match(/^\/([qp])\/([^/]+)$/);
	const handlers = collected[path] ?? (path === '/mcp' ? mcp : undefined) ?? (slug ? bySlug[slug[1]] : undefined);
	if (!handlers) return;

	const handler = handlers[request.method === 'HEAD' ? 'GET' : request.method] as
		| ((request: Request, context: { params: Promise<object> }) => Promise<Response>)
		| undefined;
	if (!handler) return new Response(null, { status: 405 });
	const answer = await handler(request, {
		params: Promise.resolve(slug ? { slug: decodeURIComponent(slug[2]) } : {}),
	});
	// A Response goes out as it is, without what 1.headers.ts set: another site's page could then not read the answer
	const headers = new Headers(response.headers);
	answer.headers.forEach((value, name) =>
		name === 'set-cookie' ? headers.append(name, value) : headers.set(name, value),
	);
	return new Response(answer.body, { status: answer.status, headers });
}
