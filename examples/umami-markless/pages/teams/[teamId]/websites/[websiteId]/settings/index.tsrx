// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/settings/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { WebsiteSettingsBody } from '#components/settings/website-page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { t } from '#lib/i18n.ts';
import { loadWebsiteSettings } from '#server/pages/website-settings.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId/settings, and the same under a team. */
export default function WebsiteSettingsPage({ params }: PageProps<{ websiteId: string; teamId?: string }>) @{
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${params.websiteId}/settings`;
	const shell = computed(async () => loadShell(base, ''));
	const view = computed(async () => loadWebsiteSettings(params.websiteId, params.teamId ?? ''));
	@try {
		<Shell shell={shell}>
			<title>{`${t('label.settings')} | Umami`}</title>
			<WebsiteSettingsBody site={view} />
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
