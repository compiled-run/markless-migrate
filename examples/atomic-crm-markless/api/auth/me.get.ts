// GET /api/auth/me: the signed-in sale, or 401 (also for a disabled sale, whose session is refused).
import type { EndpointHttpContext } from '@markless/router';
import { currentSale, isInitialized } from '../../server/auth.ts';
import { db, json } from '../../server/http.ts';

export default async function me(ctx: EndpointHttpContext) {
	const sale = await currentSale(db(), ctx.request.headers.get('cookie'));
	return sale ? json({ sale }) : json({ initialized: await isInitialized(db()) }, { status: 401 });
}
