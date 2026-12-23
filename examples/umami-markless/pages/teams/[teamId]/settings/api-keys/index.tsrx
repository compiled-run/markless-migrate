// Written by scripts/team-pages.mjs from pages/settings/api-keys/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { SettingsBody } from '#components/settings/settings-body.tsrx';
import { Shell } from '#components/shell.tsrx';
import { ApiKeys } from '#components/settings/api-keys.tsrx';
import { loadApiKeys } from '#server/pages/settings.ts';
import { t } from '#lib/i18n.ts';
import { loadShell } from '#server/shell.ts';

export default function ApiKeysPage({ params, url }: PageProps<{ teamId?: string }>) @{
	const search = computed(() => url.search);
	const shell = computed(async () => loadShell(`${params.teamId ? `/teams/${params.teamId}` : ''}/settings/api-keys`, ''));
	const view = computed(async () => loadApiKeys());
	@try {
		<Shell shell={shell}>
			<title>API keys | Umami</title>
			<SettingsBody inset="24px"><ApiKeys grid={view} /></SettingsBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
