// Links that count who follows them, and pixels that count who loads them: their lists, their numbers, their settings.
import { GET as linkCharts } from '@/app/api/links/charts/route';
import { GET as linkRoute } from '@/app/api/links/[linkId]/route';
import { GET as linkShares } from '@/app/api/links/[linkId]/shares/route';
import { GET as linksRoute } from '@/app/api/links/route';
import { GET as pixelCharts } from '@/app/api/pixels/charts/route';
import { GET as pixelRoute } from '@/app/api/pixels/[pixelId]/route';
import { GET as pixelShares } from '@/app/api/pixels/[pixelId]/shares/route';
import { GET as pixelsRoute } from '@/app/api/pixels/route';
import { GET as teamLinks } from '@/app/api/teams/[teamId]/links/route';
import { GET as teamPixels } from '@/app/api/teams/[teamId]/pixels/route';
import { GET as teamUsers } from '@/app/api/teams/[teamId]/users/route';
import { GET as metricsRoute } from '@/app/api/websites/[websiteId]/metrics/route';
import { GET as pageviewsRoute } from '@/app/api/websites/[websiteId]/pageviews/route';
import { GET as statsRoute } from '@/app/api/websites/[websiteId]/stats/route';
import { ROLES } from '@/lib/constants';
import { t } from '../../lib/i18n.ts';
import { ask } from '../ask.ts';
import { chartOf } from '../charts.ts';
import { dateControl, type Dates } from '../dates.ts';
import { filtersOf } from '../filters.ts';
import { gridOf } from '../grid.ts';
import { queryOf } from '../lists.ts';
import { metricRows } from '../metric-rows.ts';
import { originOf } from '../origin.ts';
import { prefs } from '../prefs.ts';
import { sectionOf } from '../section.ts';
import { shareRows } from '../shares.ts';
import { signIn } from '../sign-in.ts';
import { metric, worldOf, type Metric } from './overview.ts';
import { sparkline } from './websites.ts';

export type Kind = 'links' | 'pixels';
const OF = {
	links: {
		list: linksRoute,
		team: teamLinks,
		charts: linkCharts,
		one: linkRoute,
		param: 'linkId',
		shares: linkShares,
		at: 'q',
		name: 'link',
	},
	pixels: {
		list: pixelsRoute,
		team: teamPixels,
		charts: pixelCharts,
		one: pixelRoute,
		param: 'pixelId',
		shares: pixelShares,
		at: 'p',
		name: 'pixel',
	},
} as const;

/** Where the addresses given out begin; an installation can keep them on another host. */
const hostOf = (kind: Kind) =>
	(kind === 'links' ? process.env.LINKS_URL : process.env.PIXELS_URL) || `${originOf()}/${OF[kind].at}`;
const homeOf = (kind: Kind, teamId: string) => `${teamId ? `/teams/${teamId}` : ''}/${kind}`;

export async function loadTrackedList(kind: Kind, teamId: string, search: string) {
	const { list, team, charts, name } = OF[kind];
	const query = queryOf(search);
	const { user } = (await signIn())!;
	const { search: find, page, orderBy, sortDescending } = query;
	const asked = { search: find, page: page ?? 1, orderBy, sortDescending };
	const [found, members] = await Promise.all([
		teamId ? ask(team, { teamId }, asked) : ask(list, {}, asked),
		teamId ? ask(teamUsers, { teamId }) : null,
	]);
	const ids = found.data.map(({ id }: any) => id);
	const { data: lines = {} } = ids.length
		? await ask(charts, {}, { ids: ids.join(','), timezone: prefs().timezone })
		: {};
	const canEdit = members
		? members.data.some((one: any) => one.userId === user.id && one.role !== ROLES.teamViewOnly)
		: user.role !== ROLES.viewOnly;
	const home = homeOf(kind, teamId);
	const host = hostOf(kind);
	const isLink = kind === 'links';
	return {
		kind,
		teamId,
		host,
		title: t(`label.${kind}`),
		canAdd: canEdit && user.role !== ROLES.viewOnly,
		names: found.data.map(({ id, name }: any) => ({ id, name })) as readonly { id: string; name: string }[],
		grid: gridOf(
			found,
			[
				{ key: 'name', label: t('label.name'), sort: 'name' },
				{ key: 'slug', label: isLink ? t('label.link') : 'URL', sort: 'slug' },
				...(isLink ? [{ key: 'url', label: t('label.destination-url'), sort: 'url' }] : []),
				{ key: 'chart', label: `${t('label.visitors')} (7d)` },
				{
					key: 'created',
					label: t('label.created'),
					sort: 'createdAt',
					first: 'desc' as const,
					width: '180px',
				},
			],
			({ id, name, slug, url, createdAt }) => {
				const chart = lines[id];
				return {
					name: { text: name, href: `${home}/${id}` },
					slug: { text: `${host}/${slug}`, href: `${host}/${slug}`, out: true, glyph: 'out' },
					...(isLink && { url: { text: url, href: url, out: true, glyph: 'out' } }),
					chart: {
						line: sparkline(chart?.values ?? []) || ' ',
						title: `${(chart?.total ?? 0).toLocaleString(prefs().locale)} ${t('label.visitors').toLocaleLowerCase()}`,
					},
					created: { date: createdAt },
				};
			},
			{
				query,
				canSearch: true,
				actionWidth: '72px',
				actions: canEdit
					? ({ id }) => ({ edit: t('label.edit'), href: `${home}/${id}/edit`, remove: t('label.delete') })
					: undefined,
			},
		),
		what: t(`label.${name}`),
	};
}
export type TrackedListView = Awaited<ReturnType<typeof loadTrackedList>>;

export async function headerOf(kind: Kind, id: string, home: string, shareToken?: string) {
	const { one, param } = OF[kind];
	const { name, url = '', slug } = await ask(one, { [param]: id }, {}, shareToken);
	return {
		id,
		kind,
		name: name as string,
		url: url as string,
		slug: slug as string,
		href: `${home}/${id}`,
		edit: `${home}/${id}/edit`,
		view: `${hostOf(kind)}/${slug}`,
	};
}
export type TrackedHeader = Awaited<ReturnType<typeof headerOf>>;

const PANELS = [
	{
		key: 'sources',
		title: 'label.sources',
		tabs: [
			['referrer', 'label.referrers', 'label.domain'],
			['channel', 'label.channels', 'label.type'],
		],
	},
	{
		key: 'environment',
		title: 'label.environment',
		tabs: [
			['browser', 'label.browsers', 'label.browser'],
			['os', 'label.os', 'label.os'],
			['device', 'label.devices', 'label.device'],
		],
	},
	{
		key: 'location',
		title: 'label.location',
		tabs: [
			['country', 'label.countries', 'label.country'],
			['region', 'label.regions', 'label.region'],
			['city', 'label.cities', 'label.city'],
		],
	},
] as const;

/** What a link or a pixel is counted by: it has no visits that end, so no bounces. */
export function trackedMetrics({ visitors, visits, pageviews, comparison: old }: any, dates: Dates): Metric[] {
	const show = !dates.isAllTime && dates.hasComparison;
	return [
		metric('visitors', t('label.visitors'), visitors, old.visitors, 'number', show),
		metric('visits', t('label.visits'), visits, old.visits, 'number', show),
		metric('views', t('label.views'), pageviews, old.pageviews, 'number', show),
	];
}

/** One link's or pixel's page: like a site's first page, with what a link can know. `path` is the address its own links narrow. */
export async function loadTracked(
	kind: Kind,
	id: string,
	home: string,
	search: string,
	{
		shareToken,
		canFilter = true,
		path = `${home}/${id}`,
	}: { shareToken?: string; canFilter?: boolean; path?: string } = {},
) {
	const { get, asked, dates, query } = sectionOf(id, path, search, shareToken);
	const [header, stats, views, world, ...lists] = await Promise.all([
		headerOf(kind, id, home, shareToken),
		get(statsRoute, asked),
		get(pageviewsRoute, asked),
		get(metricsRoute, { ...asked, type: 'country' }),
		...PANELS.map(({ tabs }) => get(metricsRoute, { ...asked, type: tabs[0][0], limit: 10 })),
	]);
	return {
		header: { ...header, href: path },
		controls: {
			websiteId: id,
			canFilter,
			date: dateControl(dates, query, undefined),
			filters: filtersOf(query, {}),
		},
		metrics: trackedMetrics(stats, dates),
		chart: chartOf(views, dates),
		world: worldOf(world as any[]),
		panels: PANELS.map(({ key, title, tabs }, i) => ({
			key,
			title: t(title),
			tabs: tabs.map(([type, label, column]) => ({ type, label: t(label), column: t(column) })),
			rows: metricRows(tabs[0][0], lists[i] as any[], { path, query }),
		})),
	};
}
export type TrackedView = Awaited<ReturnType<typeof loadTracked>>;

export async function loadTrackedEdit(kind: Kind, id: string, teamId: string) {
	const { shares, param, name } = OF[kind];
	const [header, list] = await Promise.all([headerOf(kind, id, homeOf(kind, teamId)), ask(shares, { [param]: id })]);
	return { header, host: hostOf(kind), what: t(`label.${name}`), shares: shareRows(list.data) };
}
export type TrackedEditView = Awaited<ReturnType<typeof loadTrackedEdit>>;
