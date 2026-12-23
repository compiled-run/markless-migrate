// What an administrator sees of everyone's: users, sites, teams.
import { GET as userTwoFactorRoute } from '@/app/api/admin/users/[userId]/2fa/route';
import { GET as teamsRoute } from '@/app/api/admin/teams/route';
import { GET as usersRoute } from '@/app/api/admin/users/route';
import { GET as websitesRoute } from '@/app/api/admin/websites/route';
import { GET as twoFactorRoute } from '@/app/api/2fa/status/route';
import { GET as userRoute } from '@/app/api/users/[userId]/route';
import { ROLES } from '@/lib/constants';
import { decodePunycodeDomain } from '@/lib/format';
import { t } from '../../lib/i18n.ts';
import { ask } from '../ask.ts';
import { gridOf } from '../grid.ts';
import { queryOf } from '../lists.ts';
import { signIn } from '../sign-in.ts';
import { roleName } from './settings.ts';

const asked = (search: string) => {
	const { search: words, page, orderBy, sortDescending } = queryOf(search);
	return { search: words, page: page ?? 1, orderBy, sortDescending };
};
const own = (base: string) => ({
	menu: true,
	actions: ({ id }: { id: string }) => ({ edit: t('label.edit'), remove: t('label.delete'), href: `${base}/${id}` }),
});
const named = (list: { data: any[] }, key: string) =>
	Object.fromEntries(list.data.map((one) => [one.id, one[key]])) as Record<string, string>;
const created = { key: 'created', label: '', sort: 'createdAt', first: 'desc' as const };

export async function loadUsers(search: string) {
	const users = await ask(usersRoute, {}, asked(search));
	return {
		names: named(users, 'username'),
		grid: gridOf(
			users,
			[
				{ key: 'username', label: t('label.username'), sort: 'username', width: '2fr' },
				{ key: 'role', label: t('label.role'), sort: 'role' },
				{ key: 'websites', label: t('label.websites') },
				{ ...created, label: t('label.created') },
			],
			({ id, username, role, _count, createdAt }) => ({
				username: { text: username, href: `/admin/users/${id}` },
				role: roleName(role),
				websites: _count.websites,
				created: { date: createdAt },
			}),
			{ query: queryOf(search), canSearch: true, ...own('/admin/users'), actionWidth: '100px' },
		),
	};
}

export async function loadAdminWebsites(search: string) {
	const sites = await ask(websitesRoute, {}, asked(search));
	return gridOf(
		sites,
		[
			{ key: 'name', label: t('label.name'), sort: 'name' },
			{ key: 'domain', label: t('label.domain'), sort: 'domain' },
			{ key: 'owner', label: t('label.owner') },
			{ ...created, label: t('label.created'), width: '180px' },
		],
		({ id, name, domain, team, user, createdAt }) => ({
			name: { text: name, href: `/admin/websites/${id}` },
			domain: decodePunycodeDomain(domain) as string,
			owner: team
				? { text: team.name, href: `/admin/teams/${team.id}` }
				: { text: user?.username ?? '', href: `/admin/users/${user?.id}` },
			created: { date: createdAt },
		}),
		{ query: queryOf(search), canSearch: true, ...own('/admin/websites') },
	);
}

export async function loadAdminTeams(search: string) {
	const teams = await ask(teamsRoute, {}, asked(search));
	return gridOf(
		teams,
		[
			{ key: 'name', label: t('label.name'), sort: 'name' },
			{ key: 'members', label: t('label.members'), width: '140px' },
			{ key: 'websites', label: t('label.websites'), width: '140px' },
			{ key: 'owner', label: t('label.owner') },
			{ ...created, label: t('label.created'), width: '160px' },
		],
		(team) => {
			const owner = team.members?.find(({ role }: any) => role === ROLES.teamOwner)?.user;
			return {
				name: { text: team.name, href: `/admin/teams/${team.id}` },
				members: team._count?.members,
				websites: team._count?.websites,
				owner: owner && { text: owner.username, href: `/admin/users/${owner.id}` },
				created: { date: team.createdAt },
			};
		},
		{ query: queryOf(search), canSearch: true, ...own('/admin/teams') },
	);
}

export async function loadAdminSecurity() {
	const { isConfigured, globalRequired } = await ask(twoFactorRoute);
	return { isConfigured: !!isConfigured, globalRequired: !!globalRequired };
}

export async function loadUser(userId: string) {
	const [user, own, all] = await Promise.all([
		ask(userRoute, { userId }),
		ask(userTwoFactorRoute, { userId }),
		ask(twoFactorRoute),
	]);
	return {
		id: userId,
		username: user.username as string,
		role: user.role as string,
		isMe: (await signIn())!.user.id === userId,
		twoFactor: {
			enabled: !!own.isEnabled,
			required: !!user.twoFactorRequired,
			configured: !!all.isConfigured,
			global: !!all.globalRequired,
		},
	};
}
export type UserView = Awaited<ReturnType<typeof loadUser>>;
