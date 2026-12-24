// Boards: tiles about sites, links and pixels that someone put together. The dashboard is a visitor's own board, kept
// under their id.
import { GET as boardRoute } from '@/app/api/boards/[boardId]/route';
import { GET as boardsRoute } from '@/app/api/boards/route';
import { GET as sharesRoute } from '@/app/api/boards/[boardId]/shares/route';
import { GET as dashboardRoute } from '@/app/api/dashboard/route';
import { GET as teamBoards } from '@/app/api/teams/[teamId]/boards/route';
import { GET as teamUsers } from '@/app/api/teams/[teamId]/users/route';
import {
	getBoardEntity,
	getBoardType,
	getFirstBoardComponentEntity,
	getResolvedComponentEntity,
	isOpenBoardType,
	requiresBoardEntity,
} from '@/lib/boards';
import { CURRENCIES, ROLES } from '@/lib/constants';
import type { Board } from '@/lib/types';
import { newRow, type Row } from '../../lib/board-layout.ts';
import { isLive, partOf, type Config, type Entity } from '../../lib/board-parts.ts';
import { NO_TILE } from '../../lib/empty.ts';
import { t } from '../../lib/i18n.ts';
import { ask } from '../ask.ts';
import { dateControl } from '../dates.ts';
import { filtersOf } from '../filters.ts';
import { gridOf } from '../grid.ts';
import { queryOf } from '../lists.ts';
import { sectionOf, type Section } from '../section.ts';
import { shareRows } from '../shares.ts';
import { signIn } from '../sign-in.ts';
import { entityOf, GONE, safeTile, type Badge, type TileView } from './board-tiles.ts';
import { loadControls, type ControlsView } from './overview.ts';

const homeOf = (teamId: string) => `${teamId ? `/teams/${teamId}` : ''}/boards`;

export async function loadBoards(teamId: string, search: string) {
	const query = queryOf(search);
	const { user } = (await signIn())!;
	const asked = {
		search: query.search,
		page: query.page ?? 1,
		orderBy: query.orderBy,
		sortDescending: query.sortDescending,
	};
	const [found, members] = await Promise.all([
		teamId ? ask(teamBoards, { teamId }, asked) : ask(boardsRoute, {}, asked),
		teamId ? ask(teamUsers, { teamId }) : null,
	]);
	const home = homeOf(teamId);
	return {
		teamId,
		canAdd:
			user.role !== ROLES.viewOnly &&
			(!members || members.data.some((one: any) => one.userId === user.id && one.role !== ROLES.teamViewOnly)),
		names: found.data.map(({ id, name }: any) => ({ id, name })) as readonly { id: string; name: string }[],
		grid: gridOf(
			found,
			[
				{ key: 'name', label: t('label.name'), sort: 'name' },
				{ key: 'description', label: t('label.description'), sort: 'description' },
				{ key: 'type', label: t('label.board-type'), sort: 'type' },
				{
					key: 'created',
					label: t('label.created'),
					sort: 'createdAt',
					first: 'desc' as const,
					width: '200px',
				},
			],
			({ id, name, description, type, createdAt }) => ({
				name: { text: name, href: `${home}/${id}` },
				description: { text: description ?? '', look: 'whole' },
				type: type ? type.charAt(0).toUpperCase() + type.slice(1) : '',
				created: { date: createdAt },
			}),
			{
				query,
				canSearch: true,
				actionWidth: '100px',
				actions: ({ id }) => ({
					design: `${home}/${id}/design`,
					edit: t('label.edit'),
					href: `${home}/${id}/edit`,
					remove: t('label.delete'),
				}),
			},
		),
	};
}
export type BoardsView = Awaited<ReturnType<typeof loadBoards>>;

type Asking = { readonly shareToken?: string; readonly canFilter?: boolean };
const entityIn = (board: Partial<Board>, config?: Config | null): Entity | null => {
	const { entityType, entityId } = getResolvedComponentEntity(board, config as never);
	return entityType && entityId ? { entityType, entityId } : null;
};

/** The range and the filters over a board: those of its site, or of the first one shown on it. */
async function controlsOf(
	board: Partial<Board>,
	section: Section,
	{ shareToken, canFilter = true }: Asking,
): Promise<ControlsView | null> {
	const own = getBoardEntity(board);
	const { entityType, entityId } = own.entityId ? own : getFirstBoardComponentEntity(board);
	if (!entityId) return null;
	if (entityType === 'website')
		return loadControls(entityId, section.query, section.dates, { canFilter, shareToken });
	return {
		websiteId: entityId,
		canFilter,
		date: dateControl(section.dates, section.query, undefined),
		filters: filtersOf(section.query, {}),
	};
}

export type BoardColumn = {
	readonly key: string;
	readonly size: number;
	readonly empty: boolean;
	readonly title: string;
	readonly about: string;
	readonly badge: Badge | null;
	readonly tile: TileView;
	/** What the browser asks again every ten seconds, for a live tile. */ readonly live: string;
};
export type BoardRow = { readonly key: string; readonly columns: readonly BoardColumn[] };

/** Every tile with what it shows. Tiles about the same site ask for its name once. */
async function rowsOf(
	board: Partial<Board>,
	path: string,
	search: string,
	{ shareToken }: Asking,
): Promise<BoardRow[]> {
	const isOpen = isOpenBoardType(getBoardType(board));
	const known = new Map<string, Promise<Badge | null>>();
	const named = (entity: Entity) => {
		if (!known.has(entity.entityId)) known.set(entity.entityId, entityOf(entity, shareToken));
		return known.get(entity.entityId)!;
	};
	return Promise.all(
		(board.parameters?.rows ?? []).map(async (row) => ({
			key: row.id,
			columns: await Promise.all(
				(row.columns ?? []).map(async (column): Promise<BoardColumn> => {
					const config = column.component as Config | null;
					const entity = config && entityIn(board, config);
					const free = !!config && !!partOf(config.type)?.free;
					const shared = {
						key: column.id,
						size: column.size ?? 1,
						title: config?.title ?? '',
						about: config?.description ?? '',
						live: '',
					};
					if (!config || (!entity && !free)) return { ...shared, empty: true, badge: null, tile: NO_TILE };
					const badge = entity ? await named(entity) : null;
					const section = sectionOf(entity?.entityId ?? '', path, search, shareToken);
					const tile =
						entity && !badge
							? GONE
							: await safeTile(section, config, entity?.entityType, { domain: badge?.domain });
					return {
						...shared,
						empty: false,
						badge: isOpen ? badge : null,
						tile,
						live:
							isLive(config.type) && badge
								? JSON.stringify({ config: { type: config.type, props: config.props }, entity })
								: '',
					};
				}),
			),
		})),
	);
}

async function viewOf(board: Partial<Board>, path: string, search: string, asking: Asking) {
	const section = sectionOf('', path, search, asking.shareToken);
	const own = getBoardEntity(board);
	const [badge, controls, rows] = await Promise.all([
		own.entityId ? entityOf(own as Entity, asking.shareToken) : null,
		controlsOf(board, section, asking),
		rowsOf(board, path, search, asking),
	]);
	return { path, search, badge, controls, rows };
}

export async function loadBoard(
	boardId: string,
	home: string,
	search: string,
	asking: Asking & { path?: string } = {},
) {
	const board = await ask<Board>(boardRoute, { boardId }, {}, asking.shareToken);
	const user = asking.shareToken ? undefined : (await signIn())?.user;
	const view = await viewOf(board, asking.path ?? `${home}/${boardId}`, search, asking);
	return {
		...view,
		id: boardId,
		name: board.name,
		about: board.description ?? '',
		home: `${home}/${boardId}`,
		canClone: !!user && user.role !== ROLES.viewOnly,
		...formOf(board, user?.id ?? '', home),
	};
}
export type BoardView = Awaited<ReturnType<typeof loadBoard>>;

/** What a board's own form and the form of its copy start with. */
function formOf(board: Partial<Board>, userId: string, home: string) {
	const type = getBoardType(board, { coerceDashboard: true });
	return {
		form: {
			id: board.id ?? '',
			name: board.name ?? '',
			description: board.description ?? '',
			type,
			entityId: getBoardEntity(board).entityId ?? '',
			from: ownersOf(board.teamId ?? '', userId),
			home,
		},
	};
}
export type BoardForm = ReturnType<typeof formOf>['form'];
/** Where the sites, links and pixels a board can show are listed. */
const ownersOf = (teamId: string, userId: string) => (teamId ? `/teams/${teamId}` : `/users/${userId}`);

/** A new board's form. */
export async function loadNewBoard(teamId: string) {
	const { user } = (await signIn())!;
	return formOf({ teamId }, user.id, homeOf(teamId)).form;
}

export async function loadDashboard(search: string) {
	const board = ((await ask<Board | null>(dashboardRoute)) ?? {
		type: 'dashboard',
		parameters: { rows: [] },
	}) as Partial<Board>;
	const view = await viewOf(board, '/dashboard', search, {});
	return {
		...view,
		isEmpty: !board.parameters?.rows?.some((row) => row.columns?.some((column) => !!column.component)),
	};
}
export type DashboardView = Awaited<ReturnType<typeof loadDashboard>>;

export async function loadBoardEdit(boardId: string, teamId: string) {
	const { user } = (await signIn())!;
	const [board, shares] = await Promise.all([ask<Board>(boardRoute, { boardId }), ask(sharesRoute, { boardId })]);
	return {
		...formOf(board, user.id, homeOf(teamId)),
		home: `${homeOf(teamId)}/${boardId}`,
		shares: shareRows(shares.data),
	};
}
export type BoardEditView = Awaited<ReturnType<typeof loadBoardEdit>>;

/** The designer: the board's rows as they are saved, and what each tile shows now. */
async function designOf(
	board: Partial<Board>,
	home: string,
	path: string,
	search: string,
	title: string,
	save: string,
	canEdit: boolean,
) {
	const { user } = (await signIn())!;
	const known = (config: Config | null) => (config && partOf(config.type) ? config : null);
	const saved = (board.parameters?.rows ?? []).map((row): Row => ({
		id: row.id,
		size: row.size,
		columns: row.columns.map(({ id, size, component }) => ({
			id,
			size,
			component: known(component as Config | null),
		})),
	}));
	// `path` is the designer's own, so that a filter pressed on a tile stays in it
	const view = await viewOf(board, path, search, {});
	const entity = getBoardEntity(board);
	return {
		title,
		save,
		home,
		canEdit,
		controls: view.controls,
		search,
		board: {
			id: board.id ?? '',
			name: board.name ?? '',
			description: board.description ?? '',
			type: board.type ?? 'dashboard',
			parameters: board.parameters ?? {},
		},
		rows: board.parameters?.rows ? saved : [newRow()],
		tiles: view.rows.flatMap(({ columns }) => columns.map(({ key, tile }) => ({ key, tile }))),
		isOpen: isOpenBoardType(getBoardType(board)),
		entity: { entityType: entity.entityType ?? '', entityId: entity.entityId ?? '' },
		from: ownersOf(board.teamId ?? '', user.id),
		currencies: CURRENCIES.map(({ id, name }) => ({ value: id, label: `${id} - ${name}` })),
	};
}
export type DesignView = Awaited<ReturnType<typeof designOf>>;

export async function loadDesign(boardId: string, home: string, search: string) {
	const found = await ask<Board>(boardRoute, { boardId });
	const board = { ...found, type: getBoardType(found, { coerceDashboard: true }) };
	return designOf(
		board,
		`${home}/${boardId}`,
		`${home}/${boardId}/design`,
		search,
		board.name || t('label.untitled'),
		`/boards/${boardId}`,
		!requiresBoardEntity(board.type) || !!getBoardEntity(board).entityId,
	);
}

export async function loadDashboardDesign(search: string) {
	const board = ((await ask<Board | null>(dashboardRoute)) ?? { type: 'dashboard' }) as Partial<Board>;
	return designOf(board, '/dashboard', '/dashboard/edit', search, t('label.dashboard'), '/dashboard', true);
}

/** One tile on its own: the next look at a live one, the designer's, the preview of one not saved yet. */
export async function tilePart(
	section: Section,
	{ config = '{}', entity = 'null', preview = '' }: Record<string, string>,
): Promise<TileView> {
	const wanted = JSON.parse(config) as Config;
	const about = JSON.parse(entity) as Entity | null;
	const free = !!partOf(wanted.type)?.free;
	if (!about && !free) return NO_TILE;
	const badge = about && (await entityOf(about, section.shareToken));
	if (about && !badge) return GONE;
	return safeTile(section, wanted, about?.entityType, { domain: badge?.domain, preview: preview === 'yes' });
}
