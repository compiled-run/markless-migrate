// Written by scripts/team-pages.mjs from pages/settings/profile/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { SettingsBody } from '#components/settings/settings-body.tsrx';
import { Shell } from '#components/shell.tsrx';
import { PageHeader } from '#components/page.tsrx';
import { card } from '#lib/ui.ts';
import { loadProfile } from '#server/pages/settings.ts';
import { t } from '#lib/i18n.ts';
import { loadShell } from '#server/shell.ts';

export default function ProfilePage({ params, url }: PageProps<{ teamId?: string }>) @{
	const search = computed(() => url.search);
	const shell = computed(async () => loadShell(`${params.teamId ? `/teams/${params.teamId}` : ''}/settings/profile`, ''));
	const view = computed(async () => loadProfile());
	@try {
		<Shell shell={shell}>
			<title>Profile | Umami</title>
			<SettingsBody inset="24px">
				<PageHeader title={t('label.profile')} />
				<div class={card}>
					<div class="flex flex-col gap-6">
						<div class="flex flex-col"><span class="text-sm leading-none font-semibold">{t('label.username')}</span><span>{view.username}</span></div>
						<div class="flex flex-col"><span class="text-sm leading-none font-semibold">{t('label.role')}</span><span>{view.role}</span></div>
					</div>
				</div>
			</SettingsBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
