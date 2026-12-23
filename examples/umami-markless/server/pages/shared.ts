// What a share link opens: a site's overview, or a link, a pixel or a board as its own page shows it. Lists of none or one,
// so that the page draws whichever it is.
import { GET as boardRoute } from '@/app/api/boards/[boardId]/route';
import { ask } from '../ask.ts';
import { loadShare } from '../share.ts';
import { loadBoard } from './boards.ts';
import { loadHeader, loadOverview } from './overview.ts';
import { headerOf, loadTracked } from './tracked.ts';

/** The frame of what a link opens, and its name: there at once, while the numbers are still being counted. */
export async function loadSharedTop(slug: string, search: string) {
	const share = await loadShare(slug, '', search);
	const { kind, thing, base, token } = share;
	const header = kind ? null : await loadHeader(share.websiteId, base, token);
	const named =
		kind === 'boards'
			? await ask(boardRoute, { boardId: thing }, {}, token)
			: kind
				? await headerOf(kind, thing, base, token)
				: header;
	return { share, name: String(named?.name ?? ''), headers: header ? [header] : [] };
}

export async function loadShared(slug: string, search: string) {
	const share = await loadShare(slug, '', search);
	const { kind, thing, base, canFilter } = share;
	const asking = { shareToken: share.token, canFilter, path: base };
	return {
		sites: kind ? [] : [await loadOverview(share.websiteId, base, share.search, asking)],
		tracked:
			kind === 'links' || kind === 'pixels' ? [await loadTracked(kind, thing, base, share.search, asking)] : [],
		boards: kind === 'boards' ? [await loadBoard(thing, base, share.search, asking)] : [],
	};
}
