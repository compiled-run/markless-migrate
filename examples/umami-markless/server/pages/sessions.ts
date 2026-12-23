// /websites/:websiteId/sessions, and one visitor over the page (`?session=`).
import { isSameDay } from 'date-fns';
import { GET as fieldsRoute } from '@/app/api/websites/[websiteId]/session-data/properties/route';
import { GET as activityRoute } from '@/app/api/websites/[websiteId]/sessions/[sessionId]/activity/route';
import { GET as dataRoute } from '@/app/api/websites/[websiteId]/sessions/[sessionId]/properties/route';
import { GET as sessionRoute } from '@/app/api/websites/[websiteId]/sessions/[sessionId]/route';
import { GET as sessionsRoute } from '@/app/api/websites/[websiteId]/sessions/route';
import { DATA_TYPES } from '@/lib/constants';
import { getDisplayValue } from '@/lib/data';
import { formatDate } from '@/lib/date';
import { decodePunycodeDomain } from '@/lib/format';
import { t } from '../../lib/i18n.ts';
import { gridOf, type GridView } from '../grid.ts';
import { when } from '../lists.ts';
import { nameOf, regionName } from '../names.ts';
import { prefs } from '../prefs.ts';
import { sectionOf, type Section } from '../section.ts';
import { faceCell, typeCell } from '../session-cells.ts';
import { loadControls, loadHeader, metric, type Metric } from './overview.ts';
import type { Field } from './properties.ts';
import { favicon } from './websites.ts';

export type SessionsPart = { readonly tab: string; readonly grid?: GridView; readonly fields?: readonly Field[] };

const words = (key: string) => t(`label.${key}`);

/** The visitors' columns, on this page and wherever else a list of visits stands. */
export function sessionsGrid(
	section: Pick<Section, 'path' | 'query'>,
	list: any,
	options: Parameters<typeof gridOf>[3] = {},
): GridView {
	return gridOf(
		list,
		[
			{ key: 'id', label: words('session'), width: '100px' },
			{ key: 'visits', label: words('visits'), width: '80px' },
			{ key: 'views', label: words('views'), width: '80px' },
			{ key: 'events', label: words('events'), width: '80px' },
			{ key: 'location', label: words('location'), width: '200px' },
			{ key: 'browser', label: words('browser'), width: '140px' },
			{ key: 'os', label: words('os'), width: '140px' },
			{ key: 'device', label: words('device'), width: '140px' },
			{ key: 'lastAt', label: words('last-seen'), width: '140px' },
		],
		(row) => ({
			id: faceCell(section, row.id),
			visits: row.visits,
			views: row.views,
			events: row.events,
			location: typeCell(
				'country',
				row.country,
				`${row.city ? `${row.city}, ` : ''}${nameOf(row.country, 'country')}`,
			),
			browser: typeCell('browser', row.browser),
			os: typeCell('os', row.os),
			device: typeCell('device', row.device),
			lastAt: { date: row.createdAt },
		}),
		options,
	);
}

export async function sessionsPart(section: Section, tab: string): Promise<SessionsPart> {
	if (tab !== 'properties')
		return {
			tab: 'activity',
			grid: sessionsGrid(section, await section.get(sessionsRoute, section.paged), {
				query: section.query,
				canSearch: true,
			}),
		};
	const rows = await section.get(fieldsRoute, section.asked);
	return {
		tab,
		fields: rows.map(({ propertyName, dataType }: any) => ({ event: '', name: propertyName, type: dataType })),
	};
}

export async function loadSessions(
	websiteId: string,
	home: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const section = sectionOf(websiteId, `${home}/sessions`, search, shareToken);
	const [header, controls, part] = await Promise.all([
		loadHeader(websiteId, home, shareToken),
		loadControls(websiteId, section.query, section.dates, { canFilter, shareToken }),
		sessionsPart(section, prefs().tabs.sessions || 'activity'),
	]);
	return { header, controls, part };
}
export type SessionsView = Awaited<ReturnType<typeof loadSessions>>;

export type Fact = {
	readonly key: string;
	readonly label: string;
	readonly text: string;
	readonly title: string;
	readonly icon: string;
	readonly glyph: string;
	readonly href: string;
};

/** One visitor: who, where, with what, and everything they did. */
export async function loadSession(section: Section, sessionId: string): Promise<SessionView> {
	const data = await section.get(sessionRoute, {}, { sessionId });
	const { distinctIds = [], stitchedSessionCount } = data;
	const distinct = distinctIds.length > 1 ? `${distinctIds.length} linked IDs` : data.distinctId?.trim();
	const fact = (
		key: string,
		label: string,
		text: string | undefined,
		glyph: string,
		more: Partial<Fact> = {},
	): Fact => ({ key, label: words(label), text: text || '—', title: '', icon: '', glyph, href: '', ...more });
	const typed = (type: 'browser' | 'country' | 'device' | 'os', glyph: string) =>
		data[type]
			? fact(type, type, nameOf(data[type], type), '', {
					icon:
						type === 'os'
							? `/images/os/${data.os.toLowerCase().replaceAll(/\W/g, '-')}.png`
							: (typeCell(type, data[type]).icon ?? ''),
				})
			: fact(type, type, '', glyph);
	const seconds = data.totaltime / data.visits;
	return {
		id: data.id as string,
		canDelete: data.canDelete === true && !section.shareToken,
		metrics: [
			metric('visits', words('visits'), data.visits, 0, 'number', false),
			metric('views', words('views'), data.views, 0, 'number', false),
			metric('events', words('events'), data.events, 0, 'number', false),
			metric('duration', words('visit-duration'), seconds, 0, 'time', false),
		],
		facts: [
			fact('distinct', 'distinct-id', distinct, 'key'),
			fact('last', 'last-seen', when(data.lastAt).text, 'calendar', { title: when(data.lastAt).title }),
			fact('first', 'first-seen', when(data.firstAt).text, 'calendar', { title: when(data.firstAt).title }),
			data.referrerDomain
				? fact('referrer', 'referrer', decodePunycodeDomain(data.referrerDomain) ?? '', '', {
						icon: favicon(data.referrerDomain),
						title: data.referrerDomain,
						href: `https://${data.referrerDomain}`,
					})
				: fact('referrer', 'referrer', '', 'share'),
			typed('country', 'earth'),
			fact('region', 'region', data.region ? regionName(data.region) : '', 'pin'),
			fact('city', 'city', data.city, 'landmark'),
			typed('browser', 'window'),
			typed('os', 'cpu'),
			typed('device', 'laptop'),
			...(distinct && stitchedSessionCount > 1
				? [{ ...fact('linked', '', String(stitchedSessionCount), 'network'), label: 'Linked sessions' }]
				: []),
		],
		steps: await stepsOf(section, sessionId, {
			startAt: +new Date(data.firstAt),
			endAt: +new Date(data.lastAt),
			...(data.distinctId && { distinctId: data.distinctId }),
		}),
	};
}
export type SessionView = {
	readonly id: string;
	readonly canDelete: boolean;
	readonly metrics: readonly Metric[];
	readonly facts: readonly Fact[];
	readonly steps: readonly Step[];
};

export type Step = {
	readonly key: string;
	readonly day: string;
	readonly time: string;
	readonly color: string;
	readonly kind: 'event' | 'view';
	readonly lead: string;
	readonly text: string;
	readonly href: string;
	readonly data: string;
};

/** What a visitor did, newest first, under the day it was done. */
async function stepsOf(section: Section, sessionId: string, asked: Record<string, unknown>): Promise<Step[]> {
	const { locale } = prefs();
	const rows = await section.get(activityRoute, asked, { sessionId });
	return rows.map(({ eventId, createdAt, urlPath, eventName, visitId, hostname, hasData }: any, i: number): Step => {
		const date = section.dates.fromUtc(new Date(createdAt));
		const before = i ? section.dates.fromUtc(new Date(rows[i - 1].createdAt)) : undefined;
		return {
			key: eventId,
			day: before && isSameDay(before, date) ? '' : formatDate(date, 'PPPP', locale),
			time: formatDate(date, 'pp', locale),
			color: `#${visitId?.substring(0, 6)}`,
			kind: eventName ? 'event' : 'view',
			lead: t(eventName ? 'message.triggered-event' : 'message.viewed-page'),
			text: eventName || urlPath,
			href: eventName ? '' : `//${hostname}${urlPath}`,
			data: hasData > 0 ? eventId : '',
		};
	});
}

/** What a site said about one visitor. */
export async function sessionData(section: Section, sessionId: string) {
	const rows = await section.get(dataRoute, {}, { sessionId });
	return rows.map((row: any) => ({
		key: row.dataKey as string,
		text: getDisplayValue(row),
		type: (DATA_TYPES as any)[row.dataType] as string,
	}));
}
