// GET /api/files/<id>: a stored avatar or logo (public, as the original's bucket is).
import type { EndpointHttpContext } from '@markless/router';
import { db } from '../../server/http.ts';

export default async function file(ctx: EndpointHttpContext<{ id: string }>) {
	const row = await db().get<{ content_type: string; bytes: Uint8Array }>('select content_type, bytes from files where id = ?', [ctx.params.id]);
	if (!row) return new Response('Not found', { status: 404 });
	return new Response(row.bytes as BodyInit, { headers: { 'content-type': row.content_type, 'cache-control': 'public, max-age=31536000, immutable' } });
}
