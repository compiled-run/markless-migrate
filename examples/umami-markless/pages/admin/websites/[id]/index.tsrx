import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Shell } from '#components/shell.tsrx';
import { WebsiteSettingsBody } from '#components/settings/website-page.tsrx';
import { loadWebsiteSettings } from '#server/pages/website-settings.ts';
import { t } from '#lib/i18n.ts';
import { loadShell } from '#server/shell.ts';

/** A site as the administrator's list opens it: its own settings page, in its own menu. */
export default function AdminWebsitePage({ params }: PageProps<{ id: string; teamId?: string }>) @{
	const shell = computed(async () => loadShell(`/websites/${params.id}`, ''));
	const view = computed(async () => loadWebsiteSettings(params.id, '', true));
	@try {
		<Shell shell={shell}>
			<title>{`${view.name} | Umami`}</title>
			<WebsiteSettingsBody site={view} />
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
