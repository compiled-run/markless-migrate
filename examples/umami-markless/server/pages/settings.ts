// The pages where a visitor changes their own things: profile, security, API keys, teams.
import { GET as twoFactorRoute } from '@/app/api/2fa/status/route';
import { GET as keysRoute } from '@/app/api/me/api-keys/route';
import { GET as teamRoute } from '@/app/api/teams/[teamId]/route';
import { GET as membersRoute } from '@/app/api/teams/[teamId]/users/route';
import { GET as userTeamsRoute } from '@/app/api/users/[userId]/teams/route';
import { ROLES } from '@/lib/constants';
import { t } from '../../lib/i18n.ts';
import { ask } from '../ask.ts';
import { gridOf } from '../grid.ts';
import { queryOf } from '../lists.ts';
import { signIn } from '../sign-in.ts';

export const roleName = (role: string): string =>
	t(`label.${{ [ROLES.user]: 'user', [ROLES.admin]: 'admin', [ROLES.viewOnly]: 'view-only' }[role] ?? 'unknown'}`);
const listQuery = (search: string) => {
	const { search: words, page, orderBy, sortDescending } = queryOf(search);
	return { search: words, page: page ?? 1, orderBy, sortDescending };
};

export async function loadProfile() {
	const { user } = (await signIn())!;
	return { username: user.username as string, role: roleName(user.role) };
}

export async function loadSecurity() {
	const { isEnabled, isRequired, isConfigured } = await ask(twoFactorRoute);
	return { isEnabled: !!isEnabled, isRequired: !!isRequired, isConfigured: !!isConfigured };
}

export async function loadApiKeys() {
	const keys = await ask<any[]>(keysRoute);
	return gridOf(
		{ data: keys },
		[
			{ key: 'name', label: t('label.name') },
			{ key: 'prefix', label: t('label.api-key') },
			{ key: 'created', label: t('label.created') },
			{ key: 'used', label: t('label.last-used') },
		],
		({ name, keyPrefix, createdAt, lastUsedAt }) => ({
			name,
			prefix: { text: `${keyPrefix}…`, look: 'code' },
			created: { date: createdAt },
			used: lastUsedAt ? { date: lastUsedAt } : { text: t('label.never'), look: 'muted' },
		}),
		{ actions: () => ({ remove: t('label.delete') }), actionWidth: '48px', empty: t('message.no-api-keys') },
	);
}

const ownerOf = (team: any) => team.members?.find(({ role }: any) => role === ROLES.teamOwner)?.user;

export async function loadTeams(search: string, base: string) {
	const { user } = (await signIn())!;
	const query = queryOf(search);
	const teams = await ask(userTeamsRoute, { userId: user.id }, listQuery(search));
	return {
		canCreate: user.role !== ROLES.viewOnly,
		grid: gridOf(
			teams,
			[
				{ key: 'name', label: t('label.name'), sort: 'name' },
				{ key: 'owner', label: t('label.owner') },
				{ key: 'members', label: t('label.members'), end: true },
				{ key: 'websites', label: t('label.websites'), end: true },
			],
			(team) => ({
				name: { text: team.name, href: `${base}/${team.id}` },
				owner: ownerOf(team)?.username,
				members: team._count?.members,
				websites: team._count?.websites,
			}),
			{ query },
		),
	};
}

/** One team: its name and code, its members. Who may change what is the original's rule; the API checks it again. */
export async function loadTeam(teamId: string, search: string, isAdminPage = false) {
	const { user } = (await signIn())!;
	const query = queryOf(search);
	const [team, members, twoFactor] = await Promise.all([
		ask(teamRoute, { teamId }),
		ask(membersRoute, { teamId }, listQuery(search)),
		ask(twoFactorRoute),
	]);
	const writes = user.role !== ROLES.viewOnly;
	const own = team.members?.find(({ userId }: any) => userId === user.id)?.role;
	const isOwner = own === ROLES.teamOwner && writes;
	const canEdit = !!user.isAdmin || ((own === ROLES.teamOwner || own === ROLES.teamManager) && writes);
	const roles: Record<string, string> = {
		[ROLES.teamOwner]: 'team-owner',
		[ROLES.teamManager]: 'team-manager',
		[ROLES.teamMember]: 'team-member',
		[ROLES.teamViewOnly]: 'view-only',
	};
	return {
		id: teamId,
		me: user.id as string,
		name: team.name as string,
		accessCode: canEdit ? ((team.accessCode ?? '') as string) : '',
		isOwner,
		canEdit,
		canLeave: !isOwner && !isAdminPage,
		isAdminPage,
		memberIds: (team.members ?? []).map(({ userId }: any) => userId).join(' ') as string,
		people: members.data.map((one: any) => ({ id: one.user.id, name: one.user.username, role: one.role })) as {
			id: string;
			name: string;
			role: string;
		}[],
		twoFactor: {
			configured: !!twoFactor.isConfigured,
			global: !!twoFactor.globalRequired,
			required: !!team.twoFactorRequired,
		},
		members: gridOf(
			{ ...members, data: members.data.map((one: any) => ({ ...one, id: one.user.id })) },
			[
				{ key: 'username', label: t('label.username') },
				{ key: 'role', label: t('label.role') },
			],
			(one) => ({ username: one.user.username, role: roles[one.role] ? t(`label.${roles[one.role]}`) : '' }),
			{
				query,
				canSearch: true,
				...(canEdit && {
					actions: (one) =>
						one.role === ROLES.teamOwner
							? {}
							: { edit: t('label.edit-member'), remove: t('label.confirm') },
				}),
			},
		),
	};
}
export type TeamView = Awaited<ReturnType<typeof loadTeam>>;
export type SecurityView = Awaited<ReturnType<typeof loadSecurity>>;
