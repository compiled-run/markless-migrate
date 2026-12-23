// The kinds of list there are in full, in the order and groups of the original's WebsiteExpandedMenu.
import { t } from './i18n.ts';

const MENU: readonly (readonly [string, readonly (readonly [id: string, label: string])[]])[] = [
	[
		'pages',
		[
			['path', 'path'],
			['fullPath', 'url'],
			['entry', 'entry'],
			['exit', 'exit'],
			['title', 'title'],
			['query', 'query'],
		],
	],
	[
		'sources',
		[
			['referrer', 'referrer'],
			['channel', 'channel'],
			['domain', 'domain'],
		],
	],
	[
		'location',
		[
			['country', 'country'],
			['region', 'region'],
			['city', 'city'],
		],
	],
	[
		'environment',
		[
			['browser', 'browser'],
			['os', 'os'],
			['device', 'device'],
			['language', 'language'],
			['screen', 'screen'],
		],
	],
	[
		'utm',
		[
			['utmSource', 'source'],
			['utmMedium', 'medium'],
			['utmCampaign', 'campaign'],
			['utmContent', 'content'],
			['utmTerm', 'term'],
		],
	],
	[
		'other',
		[
			['event', 'event'],
			['hostname', 'hostname'],
			['distinctId', 'distinct-id'],
			['tag', 'tag'],
		],
	],
];

export const viewMenu = (chosen: string, without = '') =>
	MENU.map(([group, items]) => ({
		group,
		label: t(`label.${group}`),
		items: items
			.filter(([id]) => !without.split(' ').includes(id))
			.map(([id, label]) => ({ id, label: t(`label.${label}`), on: id === chosen })),
	})).filter(({ items }) => items.length > 0);

export const viewTitle = (type: string): string => {
	for (const [, items] of MENU) for (const [id, label] of items) if (id === type) return t(`label.${label}`);
	return type;
};

export const viewColumns = (type: string): string[] => {
	const session = [
		'browser',
		'os',
		'device',
		'screen',
		'language',
		'country',
		'city',
		'region',
		'distinctId',
	].includes(type);
	return ['visitors', 'visits', 'views', ...(session ? ['bounce-rate', 'visit-duration'] : [])].map((key) =>
		t(`label.${key}`),
	);
};
/** The original offers no search where the values are codes with names of their own. */
export const canFind = (type: string): boolean => !['browser', 'country', 'device', 'os'].includes(type);
