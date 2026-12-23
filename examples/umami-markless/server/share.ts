// A share link: what it opens, for whom, and which parts of it its owner chose to show.
import { GET as shareRoute } from '@/app/api/share/[slug]/route';
import { ENTITY_TYPE } from '@/lib/constants';
import { allowShareFilter, excludeShareFilterParam, getShareTheme } from '@/lib/share';
import { ask, AskError } from './ask.ts';
import { loadHeader } from './pages/overview.ts';
import { loadPreferences } from './pages/preferences.ts';
import { websiteSections } from './shell.ts';

const SECTIONS = [
	'overview',
	'events',
	'sessions',
	'realtime',
	'performance',
	'compare',
	'breakdown',
	'goals',
	'funnels',
	'journeys',
	'retention',
	'utm',
	'revenue',
	'attribution',
];

type Share = {
	shareId: string;
	shareType: number;
	parameters?: Record<string, unknown>;
	token: string;
	websiteId?: string;
	boardId?: string;
	linkId?: string;
	pixelId?: string;
};

const openShare = (slug: string) => ask<Share>(shareRoute, { slug });
const shows = (share: Share, section: string) => share.parameters?.[section] === true;

/** Where a share address leads instead: a part that is not shared to the first page, a single shared part to itself. */
export async function shareRedirect(path: string): Promise<string | undefined> {
	const [, , slug = '', ...rest] = path.split('/').map(decodeURIComponent);
	const own = `/share/${encodeURIComponent(slug)}`;
	const at = rest[0]?.includes('.') ? rest.slice(1) : rest;
	const share = await openShare(slug).catch((error) => {
		if (error instanceof AskError) return undefined;
		throw error;
	});
	if (!share || share.shareType !== ENTITY_TYPE.website) return undefined;
	const [section = ''] = at;
	const open = SECTIONS.filter((id) => shows(share, id));
	if ((section === '' || section === 'overview') && open.length === 1 && open[0] !== 'overview')
		return `${own}/${open[0]}`;
	if (section === 'overview' || (section && !open.includes(section))) return own;
	return at.length < rest.length ? [own, ...at].join('/') : undefined;
}

/** The frame of a shared page and what its reads need. `section` is refused when the link does not show it. */
export async function loadShare(slug: string, section: string, search: string) {
	const share = await openShare(slug);
	if (section && !shows(share, section)) throw new AskError(404, 'Not found');
	const { parameters, token, websiteId = '', linkId = '', pixelId = '', boardId = '' } = share;
	const canFilter = allowShareFilter(parameters as never);
	const query = Object.fromEntries(
		[...new URLSearchParams(search)].filter(([key]) => canFilter || !excludeShareFilterParam(key)),
	);
	const base = `/share/${encodeURIComponent(slug)}`;
	const { theme: _theme, ...kept } = query;
	return {
		token,
		websiteId,
		/** A link, a pixel or a board is shown whole, without a menu. */
		thing: share.shareType === ENTITY_TYPE.website ? '' : linkId || pixelId || boardId,
		kind: (linkId ? 'links' : pixelId ? 'pixels' : boardId ? 'boards' : '') as '' | 'links' | 'pixels' | 'boards',
		base,
		canFilter,
		/** One visitor can be looked at only where the visitors are shared (the original's SessionModal). */
		showsVisits: shows(share, 'sessions'),
		search: `?${new URLSearchParams(query)}`.replace(/^\?$/, ''),
		theme: (getShareTheme(parameters as never) ?? '') as string,
		sections: websiteSections(base, section && section !== 'overview' ? `${base}/${section}` : base, kept, (id) =>
			shows(share, id === 'funnel' ? 'funnels' : id),
		),
		saved: loadPreferences(),
	};
}
export type ShareView = Awaited<ReturnType<typeof loadShare>>;

/**
 * A shared page's frame with its site's header, which stand while the numbers are still being counted. The page's `view`
 * asks for it too, before its own long reads: begun at once, they would take every connection and the frame would wait.
 */
export async function loadShareTop(slug: string, section: string, search: string) {
	const share = await loadShare(slug, section, search);
	return { share, header: await loadHeader(share.websiteId, share.base, share.token) };
}
