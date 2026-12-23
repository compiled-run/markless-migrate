// /websites/:websiteId/replays: visits that were recorded, those kept by a name, and one of them to play (`?replay=`).
import { GET as replayRoute } from '@/app/api/websites/[websiteId]/replays/[replayId]/route';
import { GET as replaysRoute } from '@/app/api/websites/[websiteId]/replays/route';
import { GET as keptRoute } from '@/app/api/websites/[websiteId]/replays/saved/[replayId]/route';
import { GET as savedRoute } from '@/app/api/websites/[websiteId]/replays/saved/route';
import { t } from '../../lib/i18n.ts';
import { gridOf, type GridView } from '../grid.ts';
import { nameOf } from '../names.ts';
import { prefs } from '../prefs.ts';
import { sectionOf, type Section } from '../section.ts';
import { faceCell, typeCell } from '../session-cells.ts';
import { loadControls } from './overview.ts';
import { loadSession, type Fact } from './sessions.ts';

export type ReplaysPart = {
	readonly tab: string;
	readonly grid: GridView;
	/** The ids of the recordings listed, for the arrows from one to the next. */ readonly listed: string;
	/** The shortest recording listed, in seconds; '' lists all. */ readonly shortest: string;
};
const listed = (rows: readonly any[], key: string) => rows.map((row) => row[key]).join(',');
const words = (key: string) => t(`label.${key}`);
const DIGITS = /^\d+$/;

/** 5 seconds unless the address says otherwise; 0 there means all. */
const shortestOf = (asked = '') => (asked === '0' ? '' : DIGITS.test(asked) && Number(asked) > 0 ? asked : '5');
const length = (milliseconds: number) => {
	const seconds = Math.floor(milliseconds / 1000);
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export async function replaysPart(section: Section, tab: string): Promise<ReplaysPart> {
	const { minDuration = '' } = section.query;
	const more = { query: section.query, canSearch: true };
	const shortest = shortestOf(minDuration);
	if (tab === 'saved') {
		const { page, pageSize, search } = section.query;
		const list = await section.get(savedRoute, { page, pageSize, search });
		return {
			tab,
			listed: listed(list.data, 'visitId'),
			shortest,
			grid: gridOf(
				{ ...list, data: list.data.map((row: any) => ({ ...row, id: row.visitId })) },
				[
					{ key: 'play', label: '', width: '80px' },
					{ key: 'name', label: words('name') },
					{ key: 'visitId', label: words('replay-id') },
					{ key: 'createdAt', label: words('created'), width: '160px' },
				],
				(row) => ({
					play: { play: row.visitId },
					name: row.name,
					visitId: row.visitId,
					createdAt: { date: row.createdAt },
				}),
				more,
			),
		};
	}
	const list = await section.get(replaysRoute, {
		...section.paged,
		search: section.query.search,
		minDuration: DIGITS.test(minDuration) ? minDuration : '5',
	});
	return {
		tab: 'replays',
		listed: listed(list.data, 'id'),
		shortest,
		grid: gridOf(
			list,
			[
				{ key: 'play', label: '', width: '80px' },
				{ key: 'session', label: words('session'), width: '100px' },
				{ key: 'duration', label: words('duration'), width: '100px' },
				{ key: 'eventCount', label: words('actions'), width: '80px' },
				{ key: 'location', label: words('location') },
				{ key: 'browser', label: words('browser'), width: '140px' },
				{ key: 'os', label: words('os'), width: '140px' },
				{ key: 'device', label: words('device'), width: '140px' },
				{ key: 'createdAt', label: words('recorded'), width: '160px' },
			],
			(row) => ({
				play: { play: row.id },
				session: faceCell(section, row.sessionId),
				duration: length(row.duration || 0),
				eventCount: row.eventCount,
				location: typeCell(
					'country',
					row.country,
					`${row.city ? `${row.city}, ` : ''}${nameOf(row.country, 'country')}`,
				),
				browser: typeCell('browser', row.browser),
				os: typeCell('os', row.os),
				device: typeCell('device', row.device),
				createdAt: { date: row.createdAt },
			}),
			more,
		),
	};
}

export async function loadReplays(websiteId: string, home: string, search: string) {
	const section = sectionOf(websiteId, `${home}/replays`, search);
	const [controls, part] = await Promise.all([
		loadControls(websiteId, section.query, section.dates),
		replaysPart(section, prefs().tabs.replays || 'replays'),
	]);
	return { site: { id: websiteId, href: home }, controls, part };
}
export type ReplaysView = Awaited<ReturnType<typeof loadReplays>>;

export type ReplayView = {
	readonly id: string;
	readonly session: string;
	readonly actions: string;
	readonly saved: boolean;
	/** What was recorded, as rrweb wrote it. */ readonly events: readonly unknown[];
	readonly facts: readonly Fact[];
};

/** One recording with who was recorded. */
export async function loadReplay(section: Section, replayId: string): Promise<ReplayView> {
	const [replay, kept] = await Promise.all([
		section.get(replayRoute, {}, { replayId }),
		section.get(keptRoute, {}, { replayId }),
	]);
	const visitor = replay.sessionId ? await loadSession(section, replay.sessionId) : undefined;
	return {
		id: replayId,
		session: replay.sessionId ?? '',
		actions: `${replay.eventCount} ${words('actions').toLowerCase()}`,
		saved: kept.isSaved === true,
		events: replay.events,
		facts: visitor?.facts ?? [],
	};
}
