import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { SettingsBody } from '#components/settings/settings-body.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteSettings } from '#components/settings/website.tsrx';
import { loadWebsiteSettings } from '#server/pages/website-settings.ts';
import { card } from '#lib/ui.ts';
import { t } from '#lib/i18n.ts';
import { loadShell } from '#server/shell.ts';

export default function AdminWebsitePage({ params }: PageProps<{ id: string; teamId?: string }>) @{
	const shell = computed(async () => loadShell('/admin/websites', ''));
	const view = computed(async () => loadWebsiteSettings(params.id, '', true));
	@try {
		<Shell shell={shell}>
			<title>{`${view.name} | Umami`}</title>
			<SettingsBody inset="0"><div class={card}><WebsiteSettings site={view} /></div></SettingsBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
