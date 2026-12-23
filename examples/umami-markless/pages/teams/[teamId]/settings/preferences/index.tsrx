// Written by scripts/team-pages.mjs from pages/settings/preferences/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageHeader } from '#components/page.tsrx';
import { SettingsBody } from '#components/settings/settings-body.tsrx';
import { Preferences } from '#components/settings/preferences.tsrx';
import { Shell } from '#components/shell.tsrx';
import { t } from '#lib/i18n.ts';
import { card } from '#lib/ui.ts';
import { loadPreferences } from '#server/pages/preferences.ts';
import { loadShell } from '#server/shell.ts';

export default function PreferencesPage({ params }: PageProps<{ teamId?: string }>) @{
	const teamId = params.teamId ?? '';
	const page = computed(async () => ({ shell: await loadShell(`${teamId ? `/teams/${teamId}` : ''}/settings/preferences`, ''), saved: loadPreferences() }));
	@try {
		<Shell shell={page.shell}>
			<title>Preferences | Umami</title>
			<SettingsBody inset="24px">
				<PageHeader title={t('label.preferences')} />
				<div class={card}><Preferences saved={page.saved} /></div>
			</SettingsBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
