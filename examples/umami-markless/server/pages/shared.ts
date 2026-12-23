// What a share link opens: a site's overview, or a link, a pixel or a board as its own page shows it. Lists of none or one,
// so that the page draws whichever it is.
import { loadShare } from '../share.ts';
import { loadBoard } from './boards.ts';
import { loadHeader, loadOverview } from './overview.ts';
import { loadTracked } from './tracked.ts';

export async function loadShared(slug: string, search: string) {
	const share = await loadShare(slug, '', search);
	const { kind, thing, base, canFilter } = share;
	const asking = { shareToken: share.token, canFilter, path: base };
	const [site, tracked, board] = await Promise.all([
		kind
			? null
			: Promise.all([
					loadHeader(share.websiteId, base, share.token),
					loadOverview(share.websiteId, base, share.search, asking),
				]).then(([header, view]) => ({ ...view, header })),
		kind === 'links' || kind === 'pixels' ? loadTracked(kind, thing, base, share.search, asking) : null,
		kind === 'boards' ? loadBoard(thing, base, share.search, asking) : null,
	]);
	return {
		share,
		name: site?.header.name ?? tracked?.header.name ?? board?.name ?? '',
		sites: site ? [site] : [],
		tracked: tracked ? [tracked] : [],
		boards: board ? [board] : [],
	};
}
