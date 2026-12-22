// GET /api/files/<id>: a stored avatar or logo (public, as the original's bucket is). The type is read off the bytes
// again, so a row stored before uploads were checked, or put there another way, is not trusted either: what is not a
// raster picture comes as a download. No answer from here can run anything: `nosniff` holds browsers to the type, and
// the policy gives a file opened on its own no origin, no scripts and nothing to load.
import type { EndpointHttpContext } from '@markless/router';
import { db } from '../../server/http.ts';
import { rasterType } from '../../server/images.ts';

const SAFE = { 'x-content-type-options': 'nosniff', 'content-security-policy': "sandbox; default-src 'none'" };

export default async function file(ctx: EndpointHttpContext<{ id: string }>) {
	const row = await db().get<{ bytes: Uint8Array }>('select bytes from files where id = ?', [ctx.params.id]);
	if (!row) return new Response('Not found', { status: 404, headers: { ...SAFE, 'content-type': 'text/plain; charset=utf-8' } });
	const type = rasterType(row.bytes);
	return new Response(row.bytes as BodyInit, {
		headers: { ...SAFE, 'content-type': type ?? 'application/octet-stream', 'content-disposition': type ? 'inline' : 'attachment', 'cache-control': 'public, max-age=31536000, immutable' },
	});
}
