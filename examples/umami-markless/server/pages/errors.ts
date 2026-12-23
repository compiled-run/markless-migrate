// /websites/:websiteId/errors: what went wrong in the site's pages, and one of those with every time it happened.
import { GET as eventRoute } from '@/app/api/websites/[websiteId]/errors/[issueId]/events/[eventId]/route';
import { GET as eventsRoute } from '@/app/api/websites/[websiteId]/errors/[issueId]/events/route';
import { GET as issueRoute } from '@/app/api/websites/[websiteId]/errors/[issueId]/route';
import { GET as issueValuesRoute } from '@/app/api/websites/[websiteId]/errors/[issueId]/values/route';
import { GET as issuesRoute } from '@/app/api/websites/[websiteId]/errors/route';
import { GET as statsRoute } from '@/app/api/websites/[websiteId]/errors/stats/route';
import { GET as valuesRoute } from '@/app/api/websites/[websiteId]/errors/values/route';
import { CHART_COLORS } from '@/lib/constants';
import { t } from '../../lib/i18n.ts';
import { ask } from '../ask.ts';
import { formatInTimeZone } from 'date-fns-tz';
import { getDateLocale } from '@/lib/lang';
import { barChart } from '../charts.ts';
import { datesOf, type Dates } from '../dates.ts';
import { gridOf } from '../grid.ts';
import { when, type ListQuery } from '../lists.ts';
import { nameOf } from '../names.ts';
import { prefs } from '../prefs.ts';
import { sectionOf } from '../section.ts';
import { typeCell } from '../session-cells.ts';
import { loadControls, metric } from './overview.ts';

const DAY = 86_400_000;
const FIELDS = ['release', 'environment', 'browser', 'urlPath'] as const;
const words = (key: string) => t(`errorTracking.${key}`);

function askedOf({ asked }: Dates, query: ListQuery) {
	const kept = Object.fromEntries(
		['status', 'search', ...FIELDS].filter((key) => query[key]).map((key) => [key, query[key]]),
	);
	return { startAt: asked.startAt, endAt: asked.endAt, ...kept };
}
const pageOf = (query: ListQuery) => ({ page: Math.max(1, Math.min(10_000, Number(query.page) || 1)), pageSize: 25 });

/** What a field of the filters offers, under the other filters in force. */
export async function errorValues(
	websiteId: string,
	query: ListQuery,
	issueId: string,
	type: string,
	find: string,
	shareToken?: string,
): Promise<string[]> {
	const asked = { ...askedOf(datesOf(query), query), type, value: find || undefined };
	const rows = await (issueId
		? ask(issueValuesRoute, { websiteId, issueId }, asked, shareToken)
		: ask(valuesRoute, { websiteId }, asked, shareToken));
	return rows.map(({ value }: { value: string }) => value).filter(Boolean);
}

const look = (status: string) =>
	status === 'resolved' ? 'state-good' : status === 'ignored' ? 'state' : 'state-warning';

/** The three totals, and a bar for each day of the range as UTC has it. */
function totalsOf({ asked }: Dates, stats: any) {
	const counts = new Map<string, number>((stats.series ?? []).map((row: any) => [row.date, row.occurrences]));
	const first = Math.floor(asked.startAt / DAY);
	const days = Array.from({ length: Math.max(1, Math.floor(asked.endAt / DAY) - first + 1) }, (_, i) =>
		new Date((first + i) * DAY).toISOString().slice(0, 10),
	);
	const [startDate, endDate] = [days[0], days.at(-1)].map((day) => new Date(`${day}T00:00:00`)) as [Date, Date];
	return {
		metrics: ['occurrences', 'visits', 'issues'].map((key) =>
			metric(key, words(key), Number(stats[key]) || 0, 0, 'number', false),
		),
		chart: barChart({ unit: 'day', startDate, endDate }, [
			{
				kind: 'occurrences',
				label: words('occurrences'),
				color: CHART_COLORS[0],
				drawn: 'solid',
				rows: days.map((day) => ({ x: `${day}T00:00:00`, y: counts.get(day) ?? 0 })),
			},
		]),
	};
}
export type Totals = ReturnType<typeof totalsOf>;

const filtersOf = (query: ListQuery) => FIELDS.map((name) => ({ name, label: words(name), value: query[name] ?? '' }));
const statusesOf = () => [
	{ value: '', label: words('allStatuses') },
	...['unresolved', 'resolved', 'ignored'].map((value) => ({ value, label: words(value) })),
];

export async function loadErrors(websiteId: string, home: string, search: string) {
	const section = sectionOf(websiteId, `${home}/errors`, search);
	const { dates, query } = section;
	const asked = askedOf(dates, query);
	const [controls, stats, issues] = await Promise.all([
		loadControls(websiteId, query, dates, { canFilter: false }),
		section.get(statsRoute, asked),
		section.get(issuesRoute, { ...asked, ...pageOf(query) }),
	]);
	const { status: _status, search: _search, page: _page, occurrence: _occurrence, ...kept } = query;
	const left = new URLSearchParams(kept as Record<string, string>).toString();
	const { locale } = prefs();
	return {
		site: { id: websiteId, href: home },
		controls,
		totals: totalsOf(dates, stats),
		status: query.status ?? '',
		statuses: statusesOf(),
		fields: filtersOf(query),
		title: words('title'),
		grid: gridOf(
			issues,
			[
				{ key: 'title', label: words('issue'), width: '2fr' },
				{ key: 'status', label: words('status') },
				{ key: 'occurrences', label: words('occurrences'), end: true },
				{ key: 'visits', label: words('visits'), end: true },
				{ key: 'firstSeen', label: words('firstSeen') },
				{ key: 'lastSeen', label: words('lastSeen') },
			],
			(row) => ({
				title: {
					text: row.title,
					href: `${home}/errors/${row.id}${left ? `?${left}` : ''}`,
					look: 'whole-bold',
				},
				status: { text: words(row.status), look: look(row.status) },
				occurrences: row.occurrences.toLocaleString(locale),
				visits: row.visits.toLocaleString(locale),
				firstSeen: { ...when(row.firstSeen), look: 'whole' },
				lastSeen: { ...when(row.lastSeen), look: 'whole' },
			}),
			{ query, canSearch: true },
		),
	};
}
export type ErrorsView = Awaited<ReturnType<typeof loadErrors>>;

export type Detail = { readonly key: string; readonly label: string; readonly text: string; readonly icon: string };

export async function loadIssue(websiteId: string, issueId: string, home: string, search: string) {
	const section = sectionOf(websiteId, `${home}/errors/${issueId}`, search);
	const { dates, query } = section;
	const asked = askedOf(dates, query);
	const { locale, timezone } = prefs();
	const [controls, issue, events] = await Promise.all([
		loadControls(websiteId, query, dates, { canFilter: false }),
		section.get(issueRoute, asked, { issueId }),
		section.get(eventsRoute, { ...asked, ...pageOf(query) }, { issueId }),
	]);
	const eventId: string | undefined = events.data.some((row: any) => row.id === query.occurrence)
		? query.occurrence
		: events.data[0]?.id;
	const event = eventId ? await section.get(eventRoute, {}, { issueId, eventId }) : undefined;
	const { page: _page, occurrence: _occurrence, ...kept } = query;
	const link = (more: Record<string, string>, base = section.path) =>
		`${base}?${new URLSearchParams({ ...(kept as Record<string, string>), ...more })}`;
	const icon = (key: 'browser' | 'os' | 'device', value: string) => (value ? (typeCell(key, value).icon ?? '') : '');
	const detail = (key: string, text: string, image = ''): Detail => ({
		key,
		label: words(key),
		text: text || '—',
		icon: image,
	});
	return {
		site: { id: websiteId, href: home },
		controls,
		id: issueId,
		title: issue.title as string,
		status: {
			text: words(issue.status),
			look: { resolved: 'good', ignored: 'gray' }[issue.status as string] ?? 'warning',
		},
		actions: issue.canUpdate
			? ['unresolved', 'resolved', 'ignored']
					.filter((status) => status !== issue.status)
					.map((status) => ({ status, label: words(`action-${status}`) }))
			: [],
		back: { href: link({}, `${home}/errors`), text: words('title') },
		totals: totalsOf(dates, issue),
		fields: filtersOf(query),
		occurrences: words('occurrences'),
		grid: gridOf(
			events,
			[
				{ key: 'createdAt', label: words('time') },
				{ key: 'urlPath', label: words('urlPath'), width: '2fr' },
				{ key: 'release', label: words('release') },
				{ key: 'environment', label: words('environment') },
				{ key: 'browser', label: words('browser') },
			],
			(row) => ({
				createdAt: {
					text: formatInTimeZone(new Date(row.createdAt), timezone, 'PPpp', {
						locale: getDateLocale(locale),
					} as any),
					href: link({ ...(query.page && { page: query.page }), occurrence: row.id }),
					look: row.id === eventId ? 'whole-bold' : 'whole',
				},
				urlPath: { text: row.urlPath, look: 'whole' },
				release: row.release || '—',
				environment: row.environment || '—',
				browser: row.browser ? typeCell('browser', row.browser) : '—',
			}),
			{ query, canSearch: true },
		),
		event: event
			? {
					title: words('details'),
					session: {
						href: link({
							...(query.page && { page: query.page }),
							...(query.occurrence && { occurrence: query.occurrence }),
							session: event.sessionId,
						}),
						text: words('viewSession'),
					},
					replay: event.replayId ? `${home}/replays/${event.replayId}` : '',
					replayText: words(event.replayId ? 'viewReplay' : 'noReplay'),
					path: detail('urlPath', event.urlPath),
					facts: [
						detail('release', event.release),
						detail('environment', event.environment),
						...(['browser', 'os', 'device'] as const).map((key) =>
							detail(key, event[key] ? nameOf(event[key], key) : '', icon(key, event[key])),
						),
						{
							key: 'capture',
							label: words('capture'),
							text: words(event.handled ? 'handled' : 'unhandled'),
							icon: '',
						},
					],
					message: `${event.name}: ${event.message}`,
					stack: (event.stack || words('noStack')) as string,
					tagsText: words('tags'),
					tags: Object.keys(event.tags ?? {}).length ? JSON.stringify(event.tags, null, 2) : '',
				}
			: null,
	};
}
export type IssueView = Awaited<ReturnType<typeof loadIssue>>;
