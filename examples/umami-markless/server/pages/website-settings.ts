// A site's settings: its name, the code that counts it, its share links, moving and removing it.
import { GET as sharesRoute } from '@/app/api/websites/[websiteId]/shares/route';
import { GET as websiteRoute } from '@/app/api/websites/[websiteId]/route';
import { GET as userTeamsRoute } from '@/app/api/users/[userId]/teams/route';
import { useRequest } from 'nitro/context';
import { ROLES } from '@/lib/constants';
import { decodePunycodeDomain } from '@/lib/format';
import { getRecorderConfig } from '@/lib/recorder';
import { NEW_SHARE, SHARE_SECTIONS, type Share } from '../../lib/share-sections.ts';
import { ask } from '../ask.ts';
import { signIn } from '../sign-in.ts';

/** Where this installation answers from, as the visitor wrote it. */
function originOf(): string {
	const { headers } = useRequest();
	const host = headers.get('x-forwarded-host') ?? headers.get('host') ?? 'localhost';
	return `${headers.get('x-forwarded-proto') ?? (process.env.FORCE_SSL ? 'https' : 'http')}://${host}`;
}

export async function loadWebsiteSettings(websiteId: string, teamId: string, isAdminPage = false) {
	const origin = originOf();
	const { user } = (await signIn())!;
	const [site, shares, { data: teams }] = await Promise.all([ask(websiteRoute, { websiteId }), ask(sharesRoute, { websiteId }), ask(userTeamsRoute, { userId: user.id }, { pageSize: 100 })]);
	const mine = (team: any, roles: string[]) => team.members?.some((one: any) => one.userId === user.id && roles.includes(one.role));
	const targets = teams.filter((team: any) => mine(team, [ROLES.teamOwner, ROLES.teamManager]));
	const script = (process.env.TRACKER_SCRIPT_NAME?.split(',')[0]?.trim() || 'script.js') as string;
	const config = getRecorderConfig(site.replayConfig);
	const code = (url: string) => `<script defer src="${url}" data-website-id="${websiteId}"></script>`;
	return {
		id: websiteId,
		name: site.name as string,
		domain: site.domain as string,
		shownDomain: (decodePunycodeDomain(site.domain) ?? '') as string,
		isTeamSite: !!site.teamId,
		me: user.id as string,
		isAdminPage,
		list: `${teamId ? `/teams/${teamId}` : ''}/websites`,
		home: `${teamId ? `/teams/${teamId}` : ''}/websites/${websiteId}`,
		canTransfer: teamId ? teams.some((team: any) => team.id === teamId && mine(team, [ROLES.teamOwner])) : targets.length > 0,
		teams: targets.map(({ id, name }: any) => ({ value: id as string, label: name as string })),
		code: code(script.startsWith('http') ? script : `${origin}/${script}`),
		recorderCode: code(`${origin}/recorder.js`),
		recorder: { replayEnabled: config.replayEnabled === true, heatmapEnabled: config.heatmapEnabled === true, sampleRate: config.sampleRate ?? 0.15, heatmapSampleRate: config.heatmapSampleRate ?? 0.15, maskLevel: config.maskLevel ?? 'moderate', maxDuration: String(config.maxDuration ?? 300000), blockSelector: config.blockSelector ?? '' },
		shares: shares.data.map(({ id, name, slug, parameters }: any): Share => ({
			id,
			name: name ?? '',
			slug,
			url: `${origin}/share/${slug}`,
			canFilter: parameters?.allowFilter ?? true,
			theme: parameters?.theme || 'system',
			shown: SHARE_SECTIONS.flatMap(({ items }) => items.filter((section) => parameters?.[section] ?? NEW_SHARE.shown.includes(section))),
		})) as readonly Share[],
	};
}
export type WebsiteSettingsView = Awaited<ReturnType<typeof loadWebsiteSettings>>;
