// What a board can show, as its designer offers it (the original's boardComponentRegistry.tsx).
import { isBoardComponentSupported, type BoardEntityType } from '../src/lib/boards.ts';
import type { Choice } from '../components/choice.tsrx';

export type PartField = 'reportId' | 'eventName' | 'propertyName' | 'param' | 'type' | 'limit' | 'currency' | 'text';
export type Props = Readonly<Partial<Record<PartField | 'dataType', string | number>>>;
export type Part = {
	readonly type: string;
	readonly name: string;
	readonly about: string;
	readonly group: string;
	readonly icon: string;
	readonly fields: readonly PartField[];
	readonly props: Props;
	/** Shows nothing of a site. */ readonly free?: boolean;
};
export type Entity = { readonly entityType: BoardEntityType; readonly entityId: string };
export type Config = {
	readonly type: string;
	readonly title?: string;
	readonly description?: string;
	readonly props?: Props;
	readonly websiteId?: string;
} & Partial<Entity>;

const part = (
	group: string,
	type: string,
	name: string,
	icon: string,
	about: string,
	props: Props = {},
	fields = Object.keys(props) as PartField[],
): Part => ({ type, name, about, group, icon, fields, props });
const money = { currency: 'USD' };

/** In the order of the designer's list. */
export const PARTS: readonly Part[] = [
	part('Traffic', 'WebsiteMetricsBar', 'Metrics bar', 'panel', 'Key metrics: views, visitors, bounces, time on site'),
	part('Traffic', 'WebsiteChart', 'Visitors chart', 'columns', 'Page views and visitors over time'),
	part('Traffic', 'MetricsTable', 'Metrics table', 'sheet', 'Table of metrics by dimension', {
		type: 'path',
		limit: 10,
	}),
	part('Traffic', 'WorldMap', 'World map', 'globe', 'Geographic distribution of visitors'),
	part('Traffic', 'WeeklyTraffic', 'Weekly traffic', 'calendar', 'Traffic heatmap by day and hour'),
	part(
		'Events',
		'EventsMetricsBar',
		'Event metrics bar',
		'panel',
		'Key metrics: visitors, visits, events, unique events',
	),
	part('Events', 'EventsChart', 'Events chart', 'pie', 'Custom events over time'),
	part(
		'Events',
		'EventProperties',
		'Event properties',
		'pie',
		'List and pie chart for one property of an event',
		{ limit: 10 },
		['eventName', 'propertyName', 'limit'],
	),
	part('Behavior', 'Goal', 'Goal', 'target', 'Conversion progress for a saved goal', {}, ['reportId']),
	part('Behavior', 'Funnel', 'Funnel', 'branch', 'Step conversion for a saved funnel', {}, ['reportId']),
	part('Realtime', 'RealtimeHeader', 'Realtime metrics bar', 'panel', 'Live views, visitors, events, and countries'),
	part('Realtime', 'RealtimeChart', 'Realtime chart', 'activity', 'Live visitors and page views by minute'),
	part('Realtime', 'RealtimeActiveUsers', 'Active users', 'users', 'Current visitors online'),
	part('Growth', 'UTM', 'UTM', 'pie', 'List and pie chart for one UTM parameter', { param: 'utm_source', limit: 10 }),
	part(
		'Revenue',
		'RevenueMetricsBar',
		'Revenue metrics bar',
		'panel',
		'Revenue summary: total, AOV, ARPU, orders, and customers',
		money,
	),
	part('Revenue', 'RevenueChart', 'Revenue chart', 'columns', 'Revenue over time', money),
	part(
		'Revenue',
		'RevenueMetricsTable',
		'Revenue metrics table',
		'sheet',
		'Revenue breakdown by source or location',
		{ type: 'referrer', ...money },
	),
	{ ...part('Content', 'TextBlock', 'Text', 'file', 'Free-form text content', { text: '' }), free: true },
];
export const partOf = (type: string | undefined): Part | undefined => PARTS.find((one) => one.type === type);
export const isLive = (type: string): boolean => type.startsWith('Realtime');

const choices = (all: string): Choice[] =>
	all.split(', ').map((one) => ({ value: one.split(' ')[0]!, label: one.slice(one.indexOf(' ') + 1) }));
const METRICS = choices(
	'path Path, fullPath URL, entry Entry page, exit Exit page, title Title, query Query, referrer Referrer, channel Channel, country Country, region Region, city City, browser Browser, os OS, device Device, language Language, screen Screen, utmSource UTM Source, utmMedium UTM Medium, utmCampaign UTM Campaign, utmContent UTM Content, utmTerm UTM Term, event Event, hostname Hostname',
);
const TRACKED = METRICS.filter(({ value }) =>
	['referrer', 'channel', 'browser', 'os', 'device', 'country', 'region', 'city'].includes(value),
);
const PAID = choices('referrer Referrers, channel Channels, country Countries, region Regions');
export const LIMITS = choices('5 5, 10 10, 20 20');
export const PARAMS = choices(
	'utm_source Source, utm_medium Medium, utm_campaign Campaign, utm_content Content, utm_term Term',
);
export const typesOf = (part: string, kind: string): readonly Choice[] =>
	part === 'RevenueMetricsTable' ? PAID : kind === 'website' ? METRICS : TRACKED;

/** What a newly chosen part starts with. */
export function startOf(part: Part, kind: string): Props {
	if (part.type !== 'MetricsTable') return part.props;
	return typesOf(part.type, kind).some(({ value }) => value === part.props.type)
		? part.props
		: { ...part.props, type: TRACKED[0]!.value };
}

/** The list of the designer: the name of a group, then its parts. `chosen` stays in it even where it cannot be used. */
export type Line = {
	readonly key: string;
	readonly head: boolean;
	readonly name: string;
	readonly about: string;
	readonly icon: string;
	readonly on: boolean;
};
export function linesOf(kind: string, chosen: string): Line[] {
	const offered = PARTS.filter(
		({ type }) => type === chosen || isBoardComponentSupported(type, kind as BoardEntityType),
	);
	return offered.flatMap(({ type, name, about, icon, group }, i): Line[] => {
		const line = { key: type, head: false, name, about, icon, on: type === chosen };
		return group === offered[i - 1]?.group
			? [line]
			: [{ key: group, head: true, name: group, about: '', icon: '', on: false }, line];
	});
}
