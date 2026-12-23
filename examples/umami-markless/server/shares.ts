// The share links of a site, a link, a pixel or a board, as its settings list them.
import { NEW_SHARE, SHARE_SECTIONS, type Share } from '../lib/share-sections.ts';
import { originOf } from './origin.ts';

export const shareRows = (shares: readonly any[]): readonly Share[] =>
	shares.map(({ id, name, slug, parameters }) => ({
		id,
		name: name ?? '',
		slug,
		url: `${originOf()}/share/${slug}`,
		canFilter: parameters?.allowFilter ?? true,
		theme: parameters?.theme || 'system',
		shown: SHARE_SECTIONS.flatMap(({ items }) =>
			items.filter((section) => parameters?.[section] ?? NEW_SHARE.shown.includes(section)),
		),
	}));
