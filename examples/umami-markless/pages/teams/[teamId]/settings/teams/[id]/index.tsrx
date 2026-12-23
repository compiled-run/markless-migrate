// Written by scripts/team-pages.mjs from pages/settings/teams/[id]/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { SettingsBody } from '#components/settings/settings-body.tsrx';
import { Shell } from '#components/shell.tsrx';
import { Team } from '#components/settings/team.tsrx';
import { loadTeam } from '#server/pages/settings.ts';
import { t } from '#lib/i18n.ts';
import { loadShell } from '#server/shell.ts';

export default function TeamSettingsPage({ params, url }: PageProps<{ id: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const shell = computed(async () => loadShell(`${params.teamId ? `/teams/${params.teamId}` : ''}/settings/teams`, ''));
	const view = computed(async () => loadTeam(params.id, search));
	@try {
		<Shell shell={shell}>
			<title>{`${view.name} | Umami`}</title>
			<SettingsBody inset="0"><Team team={view} /></SettingsBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
