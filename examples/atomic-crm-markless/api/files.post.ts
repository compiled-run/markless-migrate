// POST /api/files: the small file store that replaces the Storage bucket `attachments` for avatars and logos. The body
// is the file; its Content-Type is kept. Answers `{ src }`, the address it is served at.
import type { EndpointHttpContext } from '@markless/router';
import { randomUUID } from 'node:crypto';
import { json, withSale } from '../server/http.ts';

const MAX_BYTES = 5 * 1024 * 1024;

export default function upload(ctx: EndpointHttpContext) {
	return withSale(ctx, async (_sale, db) => {
		const bytes = new Uint8Array(await ctx.request.arrayBuffer());
		if (!bytes.length) return json({ message: 'empty file' }, { status: 400 });
		if (bytes.length > MAX_BYTES) return json({ message: 'file too large' }, { status: 413 });
		const type = (ctx.request.headers.get('content-type') ?? 'application/octet-stream').split(';')[0]!.trim();
		const ext = ctx.url.searchParams.get('ext')?.replace(/[^a-z0-9]/gi, '') ?? '';
		const id = `${randomUUID()}${ext ? `.${ext}` : ''}`;
		await db.run('insert into files (id, content_type, bytes, created_at) values (?, ?, ?, ?)', [id, type, bytes, new Date().toISOString()]);
		return json({ src: `/api/files/${id}`, path: id, type }, { status: 201 });
	});
}
