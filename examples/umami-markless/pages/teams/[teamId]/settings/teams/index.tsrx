// Written by scripts/team-pages.mjs from pages/settings/teams/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { SettingsBody } from '#components/settings/settings-body.tsrx';
import { Shell } from '#components/shell.tsrx';
import { Teams } from '#components/settings/teams.tsrx';
import { loadTeams } from '#server/pages/settings.ts';
import { t } from '#lib/i18n.ts';
import { loadShell } from '#server/shell.ts';

export default function TeamsSettingsPage({ params, url }: PageProps<{ teamId?: string }>) @{
	const search = computed(() => url.search);
	const shell = computed(async () => loadShell(`${params.teamId ? `/teams/${params.teamId}` : ''}/settings/teams`, ''));
	const view = computed(async () => loadTeams(search, '/settings/teams'));
	@try {
		<Shell shell={shell}>
			<title>Teams | Umami</title>
			<SettingsBody inset="0"><Teams grid={view.grid} canCreate={view.canCreate} /></SettingsBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
