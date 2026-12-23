import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { SettingsBody } from '#components/settings/settings-body.tsrx';
import { Shell } from '#components/shell.tsrx';
import { AdminList } from '#components/settings/admin-list.tsrx';
import { loadAdminTeams } from '#server/pages/admin.ts';
import { t } from '#lib/i18n.ts';
import { loadShell } from '#server/shell.ts';

export default function AdminTeamsPage({ params, url }: PageProps<{ teamId?: string }>) @{
	const search = computed(() => url.search);
	const shell = computed(async () => loadShell('/admin/teams', ''));
	const view = computed(async () => loadAdminTeams(search));
	@try {
		<Shell shell={shell}>
			<title>Teams | Admin | Umami</title>
			<SettingsBody inset="8px"><AdminList kind="teams" grid={view} /></SettingsBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
