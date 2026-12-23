// The pages a share link can show, as the settings list them.
export const SHARE_SECTIONS = [
	{ id: 'traffic', items: ['overview', 'events', 'sessions', 'compare', 'breakdown'] },
	{ id: 'behavior', items: ['goals', 'funnels', 'journeys', 'retention'] },
	{ id: 'growth', items: ['utm', 'revenue', 'attribution'] },
	{ id: 'monitoring', items: ['realtime', 'performance'] },
] as const;

export type Share = {
	readonly id: string;
	readonly name: string;
	readonly slug: string;
	readonly url: string;
	readonly canFilter: boolean;
	readonly theme: string;
	readonly shown: readonly string[];
};
export const NEW_SHARE: Share = {
	id: '',
	name: '',
	slug: '',
	url: '',
	canFilter: true,
	theme: 'system',
	shown: ['overview', 'events'],
};

/** What the server keeps of a share: every section by name, on or off. */
export const shareParameters = ({ canFilter, theme, shown }: Share) => ({
	...Object.fromEntries(SHARE_SECTIONS.flatMap(({ items }) => items.map((id) => [id, shown.includes(id)]))),
	allowFilter: canFilter,
	...(theme !== 'system' && { theme }),
});
