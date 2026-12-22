// GET /api/rest/<resource>?<PostgREST query>: what the original reads at /rest/v1/<resource>. `Prefer: count=exact`
// answers the total in Content-Range, as PostgREST does.
import type { EndpointHttpContext } from '@markless/router';
import { activityLog } from '../../server/functions.ts';
import { withoutGone } from '../../server/gone.ts';
import { json, withSale } from '../../server/http.ts';
import { contentRange, list } from '../../server/rest.ts';

export default function read(ctx: EndpointHttpContext<{ resource: string }>) {
	return withSale(ctx, async (_sale, db) => {
		const count = /count=exact/.test(ctx.request.headers.get('prefer') ?? '');
		const search = ctx.url.searchParams;
		const page = ctx.params.resource === 'activity_log' ? await activityLog(db, search, count) : await list(db, ctx.params.resource, withoutGone(ctx.params.resource, search, ctx.request.headers.get('cookie')), { count });
		const offset = Number(search.get('offset') ?? 0);
		return json(page.rows, { headers: count ? { 'content-range': contentRange(offset, page.rows.length, page.total) } : {} });
	});
}
