// Written by scripts/team-pages.mjs from pages/settings/security/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { SettingsBody } from '#components/settings/settings-body.tsrx';
import { Shell } from '#components/shell.tsrx';
import { Security } from '#components/settings/security.tsrx';
import { loadSecurity } from '#server/pages/settings.ts';
import { t } from '#lib/i18n.ts';
import { loadShell } from '#server/shell.ts';

export default function SecurityPage({ params, url }: PageProps<{ teamId?: string }>) @{
	const search = computed(() => url.search);
	const shell = computed(async () => loadShell(`${params.teamId ? `/teams/${params.teamId}` : ''}/settings/security`, ''));
	const view = computed(async () => loadSecurity());
	@try {
		<Shell shell={shell}>
			<title>Security | Umami</title>
			<SettingsBody inset="24px">
				<Security security={view} />
			</SettingsBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
