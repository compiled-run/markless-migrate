// POST /api/files: the small file store that replaces the Storage bucket `attachments` for avatars and logos. The body
// is the file. Only raster pictures are taken, judged from the bytes (server/images.ts): the Content-Type and the file
// name the sender gives are not used. Answers `{ src }`, the address it is served at.
import type { EndpointHttpContext } from '@markless/router';
import { randomUUID } from 'node:crypto';
import { json, withSale } from '../server/http.ts';
import { EXTENSION, rasterType } from '../server/images.ts';

const MAX_BYTES = 5 * 1024 * 1024;

export default function upload(ctx: EndpointHttpContext) {
	return withSale(ctx, async (_sale, db) => {
		const most = Math.min(MAX_BYTES, db.maxBlob ?? MAX_BYTES);
		const tooLarge = () => json({ message: 'file too large' }, { status: 413 });
		if (Number(ctx.request.headers.get('content-length') ?? 0) > most) return tooLarge();
		const bytes = new Uint8Array(await ctx.request.arrayBuffer());
		if (!bytes.length) return json({ message: 'empty file' }, { status: 400 });
		if (bytes.length > most) return tooLarge();
		const type = rasterType(bytes);
		if (!type) return json({ message: 'only PNG, JPEG, GIF and WebP pictures are accepted' }, { status: 415 });
		const id = `${randomUUID()}.${EXTENSION[type]}`;
		await db.run('insert into files (id, content_type, bytes, created_at) values (?, ?, ?, ?)', [id, type, bytes, new Date().toISOString()]);
		return json({ src: `/api/files/${id}`, path: id, type }, { status: 201 });
	});
}
