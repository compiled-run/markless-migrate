// What the frame around every page shows: who is signed in, their teams, the menu for where they are.
import { GET as linksRoute } from '@/app/api/links/route';
import { GET as pixelsRoute } from '@/app/api/pixels/route';
import { GET as boardsRoute } from '@/app/api/boards/route';
import { GET as teamLinksRoute } from '@/app/api/teams/[teamId]/links/route';
import { GET as teamPixelsRoute } from '@/app/api/teams/[teamId]/pixels/route';
import { GET as teamBoardsRoute } from '@/app/api/teams/[teamId]/boards/route';
import { GET as teamWebsitesRoute } from '@/app/api/teams/[teamId]/websites/route';
import { GET as userWebsitesRoute } from '@/app/api/users/[userId]/websites/route';
import { GET as teamRoute } from '@/app/api/teams/[teamId]/route';
import { GET as websiteRoute } from '@/app/api/websites/[websiteId]/route';
import { GET as linkRoute } from '@/app/api/links/[linkId]/route';
import { GET as pixelRoute } from '@/app/api/pixels/[pixelId]/route';
import { GET as boardRoute } from '@/app/api/boards/[boardId]/route';
import { getAllUserTeams } from '@/queries/prisma';
import { buildPath, getQueryString } from '@/lib/url';
import { t } from '../lib/i18n.ts';
import { askMaybe } from './ask.ts';
import { prefs } from './prefs.ts';
import { signIn } from './sign-in.ts';

export type NavItem = {
	readonly id: string;
	readonly label: string;
	readonly icon: string;
	readonly href: string;
	readonly selected: boolean;
};
export type NavSection = { readonly id: string; readonly label: string; readonly items: readonly NavItem[] };
export type Entity = {
	readonly kind: 'websites' | 'links' | 'pixels' | 'boards';
	readonly id: string;
	readonly name: string;
	readonly base: string;
	readonly from: string;
	readonly options: readonly { readonly id: string; readonly name: string }[];
};
export type ShellView = {
	readonly path: string;
	readonly name: string;
	readonly isAdmin: boolean;
	readonly teamId: string;
	readonly team: string;
	readonly locale: string;
	readonly teams: readonly { readonly id: string; readonly name: string; readonly current: boolean }[];
	readonly entity: Entity | null;
	readonly back: string;
	readonly sections: readonly NavSection[];
	readonly passwordChange: boolean;
	readonly twoFactorSetup: boolean;
};

const ENTITY = /\/(websites|links|pixels|boards)\/([a-f0-9-]{36})/;

type Entry = readonly [id: string, label: string, icon: string, path: string];

const WEBSITE: readonly (readonly [string, readonly Entry[]])[] = [
	[
		'label.traffic',
		[
			['overview', 'label.overview', 'eye', ''],
			['events', 'label.events', 'lightning', '/events'],
			['sessions', 'label.sessions', 'user', '/sessions'],
			['compare', 'label.compare', 'compare', '/compare'],
			['breakdown', 'label.breakdown', 'sheet', '/breakdown'],
		],
	],
	[
		'label.behavior',
		[
			['goals', 'label.goals', 'target', '/goals'],
			['funnel', 'label.funnels', 'funnel', '/funnels'],
			['journeys', 'label.journeys', 'path', '/journeys'],
			['retention', 'label.retention', 'magnet', '/retention'],
			['replays', 'label.replays', 'video', '/replays'],
			['heatmaps', 'label.heatmaps', 'flame', '/heatmaps'],
		],
	],
	[
		'label.audience',
		[
			['segments', 'label.segments', 'pie', '/segments'],
			['cohorts', 'label.cohorts', 'userplus', '/cohorts'],
		],
	],
	[
		'label.growth',
		[
			['utm', 'label.utm', 'tag', '/utm'],
			['revenue', 'label.revenue', 'money', '/revenue'],
			['attribution', 'label.attribution', 'network', '/attribution'],
		],
	],
	[
		'label.monitoring',
		[
			['realtime', 'label.realtime', 'clock', '/realtime'],
			['performance', 'label.performance', 'gauge', '/performance'],
			['errors', 'errorTracking.title', 'bug', '/errors'],
		],
	],
];
const SETTINGS: readonly Entry[] = [
	['preferences', 'label.preferences', 'settings', '/preferences'],
	['profile', 'label.profile', 'profile', '/profile'],
	['teams', 'label.teams', 'users', '/teams'],
	['security', 'label.security', 'shield', '/security'],
	['api-keys', 'label.api-keys', 'key', '/api-keys'],
];
const ADMIN: readonly Entry[] = [
	['users', 'label.users', 'user', '/users'],
	['websites', 'label.websites', 'globe', '/websites'],
	['teams', 'label.teams', 'users', '/teams'],
	['security', 'label.security', 'shield', '/security'],
];
const MAIN: readonly Entry[] = [
	['dashboard', 'label.dashboard', 'dashboard', '/dashboard'],
	['boards', 'label.boards', 'boards', '/boards'],
	['websites', 'label.websites', 'globe', '/websites'],
	['links', 'label.links', 'link', '/links'],
	['pixels', 'label.pixels', 'pixels', '/pixels'],
];

/** The website menu, also used by a share page (which has fewer of the entries). */
export function websiteSections(
	base: string,
	path: string,
	query: Record<string, string>,
	shown = (_id: string) => true,
): NavSection[] {
	const kept = {
		...query,
		search: undefined,
		page: undefined,
		event: undefined,
		compare: undefined,
		view: undefined,
		unit: undefined,
		excludeBounce: undefined,
	};
	return WEBSITE.map(([label, entries]) => ({
		id: label,
		label: t(label),
		items: entries
			.filter(([id]) => shown(id))
			.map(([id, text, icon, to]) => ({
				id,
				label: t(text),
				icon,
				href: buildPath(base + to, kept as any),
				selected: path === base + to || (id === 'errors' && path.startsWith(`${base}/errors/`)),
			})),
	})).filter((section) => section.items.length > 0);
}

function menu(path: string, team: string, entity: Entity | null, query: Record<string, string>): NavSection[] {
	if (entity?.kind === 'websites') return websiteSections(`${team}/websites/${entity.id}`, path, query);
	const items = (entries: readonly Entry[], base: string) =>
		entries.map(([id, label, icon, to]) => ({
			id,
			label: t(label),
			icon,
			href: base + to,
			selected: path.startsWith(base + to),
		}));
	if (path.includes('/settings'))
		return [{ id: 'settings', label: t('label.settings'), items: items(SETTINGS, `${team}/settings`) }];
	if (path.includes('/admin')) return [{ id: 'admin', label: t('label.manage'), items: items(ADMIN, '/admin') }];
	return [{ id: 'main', label: '', items: items(team ? MAIN.slice(1) : MAIN, team) }];
}

const ONE = {
	websites: [websiteRoute, 'websiteId'],
	links: [linkRoute, 'linkId'],
	pixels: [pixelRoute, 'pixelId'],
	boards: [boardRoute, 'boardId'],
} as const;
const MANY = {
	websites: [userWebsitesRoute, teamWebsitesRoute, 100],
	links: [linksRoute, teamLinksRoute, 20],
	pixels: [pixelsRoute, teamPixelsRoute, 20],
	boards: [boardsRoute, teamBoardsRoute, 20],
} as const;

/** The site (link, pixel, board) being looked at, and the first others to change to. */
async function loadEntity(kind: Entity['kind'], id: string, teamId: string, userId: string): Promise<Entity> {
	const [one, param] = ONE[kind];
	const [own, team, pageSize] = MANY[kind];
	const query = { pageSize, ...(kind === 'websites' && !teamId && { includeTeams: true }) };
	const [thing, list] = await Promise.all([
		askMaybe(one, { [param]: id }),
		askMaybe(teamId ? team : own, teamId ? { teamId } : { userId }, query),
	]);
	const from = teamId ? `/teams/${teamId}/${kind}` : kind === 'websites' ? `/users/${userId}/websites` : `/${kind}`;
	return {
		kind,
		id,
		name: thing?.name ?? '',
		base: `${teamId ? `/teams/${teamId}` : ''}/${kind}`,
		from: `${from}?${getQueryString(query)}`,
		options: (list?.data ?? []).map(({ id, name }: any) => ({ id, name })),
	};
}

export async function loadShell(path: string, search: string): Promise<ShellView | null> {
	const auth = await signIn();
	if (!auth) return null;
	const { user } = auth;
	const [, teamId = ''] = path.match(/^\/teams\/([a-f0-9-]{36})/) ?? [];
	const [, kind, id] = path.match(ENTITY) ?? [];
	const [teams, team, entity] = await Promise.all([
		getAllUserTeams(user.id),
		teamId ? askMaybe(teamRoute, { teamId }) : undefined,
		kind && id && !path.startsWith('/admin') ? loadEntity(kind as Entity['kind'], id, teamId, user.id) : null,
	]);
	if (teamId && !team) return null;
	const base = teamId ? `/teams/${teamId}` : '';
	const isMain = !entity && !path.includes('/settings') && !path.includes('/admin');
	return {
		path,
		name: user.username,
		isAdmin: !!auth.user.isAdmin,
		teamId,
		team: team?.name ?? '',
		teams: teams.map(({ id, name }: { id: string; name: string }) => ({ id, name, current: id === teamId })),
		locale: prefs().locale,
		entity,
		back: isMain || (entity && entity.kind !== 'websites') ? '' : `${base}/websites`,
		sections: menu(path, base, entity, Object.fromEntries(new URLSearchParams(search))),
		passwordChange: 'passwordChangeRequired' in auth && !!auth.passwordChangeRequired,
		twoFactorSetup: 'twoFactorSetupPending' in auth && !!auth.twoFactorSetupPending,
	};
}
