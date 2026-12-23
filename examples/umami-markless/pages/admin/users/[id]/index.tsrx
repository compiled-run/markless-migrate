import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { SettingsBody } from '#components/settings/settings-body.tsrx';
import { Shell } from '#components/shell.tsrx';
import { User } from '#components/settings/user.tsrx';
import { loadUser } from '#server/pages/admin.ts';
import { loadWebsites } from '#server/pages/websites.ts';
import { t } from '#lib/i18n.ts';
import { loadShell } from '#server/shell.ts';

export default function AdminUserPage({ params, url }: PageProps<{ id: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const shell = computed(async () => loadShell('/admin/users', ''));
	const view = computed(async () => ({ user: await loadUser(params.id), sites: await loadWebsites('', search, params.id) }));
	@try {
		<Shell shell={shell}>
			<title>{`${view.user.username} | Umami`}</title>
			<SettingsBody inset="0"><User user={view.user} sites={view.sites} /></SettingsBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
