// /websites and a team's /websites: the original's WebsitesDataTable and its charts, ready to show.
import { GET as charts } from '@/app/api/websites/charts/route';
import { GET as teamUsers } from '@/app/api/teams/[teamId]/users/route';
import { GET as teamWebsites } from '@/app/api/teams/[teamId]/websites/route';
import { GET as userWebsites } from '@/app/api/users/[userId]/websites/route';
import { FAVICON_URL, GROUPED_DOMAINS, ROLES } from '@/lib/constants';
import { decodePunycodeDomain } from '@/lib/format';
import { t } from '../../lib/i18n.ts';
import { ask } from '../ask.ts';
import { pager, queryOf, sortedBy, when } from '../lists.ts';
import { prefs } from '../prefs.ts';
import { signIn } from '../sign-in.ts';

export function favicon(domain: string | null): string {
	if (process.env.PRIVATE_MODE) return '';
	const host = domain?.match(/^(?:https?:\/\/)?(?:[^@\n]+@)?([^:/\n?=]+)/im)?.[1];
	if (!host) return '';
	return (process.env.FAVICON_URL || FAVICON_URL).replace(
		/\{\{\s*domain\s*}}/,
		(GROUPED_DOMAINS as any)[host]?.domain || host,
	);
}

export function sparkline(values: readonly number[]): string {
	const top = Math.max(...values, 0);
	const low = Math.min(...values, 0);
	return values
		.map(
			(value, i) =>
				`${values.length === 1 ? 48 : (i / (values.length - 1)) * 96},${22 - ((value - low) / (top - low || 1)) * 20}`,
		)
		.join(' ');
}

/** `userId`: someone else's sites, for an administrator. */
export async function loadWebsites(teamId: string, search: string, userId = '') {
	const query = queryOf(search);
	const auth = (await signIn())!;
	const { search: name, page, orderBy, sortDescending } = query;
	const asked = { search: name, page: page ?? 1, orderBy, sortDescending };
	const [list, members] = await Promise.all([
		teamId ? ask(teamWebsites, { teamId }, asked) : ask(userWebsites, { userId: userId || auth.user.id }, asked),
		teamId ? ask(teamUsers, { teamId }) : null,
	]);
	const ids = list.data.map((site: { id: string }) => site.id);
	const { data: lines = {} } = ids.length
		? await ask(charts, {}, { ids: ids.join(','), timezone: prefs().timezone })
		: {};
	const viewOnly = auth.user.role === ROLES.viewOnly;
	const canEdit = members
		? members.data.some((one: any) => one.userId === auth.user.id && one.role !== ROLES.teamViewOnly)
		: !viewOnly;
	const base = teamId ? `/teams/${teamId}/websites` : '/websites';
	const { locale, cards } = prefs();
	return {
		teamId,
		canEdit,
		canAdd: canEdit && !viewOnly,
		cards,
		search: name ?? '',
		empty: list.data.length ? '' : t('message.no-data-available'),
		pager: pager(list),
		sorted: {
			name: sortedBy(query, 'name'),
			domain: sortedBy(query, 'domain'),
			created: sortedBy(query, 'createdAt'),
		},
		rows: list.data.map((site: any) => {
			const created = when(site.createdAt);
			const chart = lines[site.id];
			return {
				id: site.id as string,
				name: site.name as string,
				domain: decodePunycodeDomain(site.domain) as string,
				icon: favicon(site.domain),
				href: `${base}/${site.id}`,
				edit: `${base}/${site.id}/settings`,
				visitors: `${(chart?.total ?? 0).toLocaleString(locale)} ${t('label.visitors').toLocaleLowerCase()}`,
				line: sparkline(chart?.values ?? []),
				created: created.text,
				createdAt: created.title,
			};
		}),
	};
}

export type WebsitesView = Awaited<ReturnType<typeof loadWebsites>>;
