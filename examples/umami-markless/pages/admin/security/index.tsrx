import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { SettingsBody } from '#components/settings/settings-body.tsrx';
import { Shell } from '#components/shell.tsrx';
import { PageHeader } from '#components/page.tsrx';
import { card } from '#lib/ui.ts';
import { Switch } from '#components/form-fields.tsrx';
import { api } from '#lib/api.ts';
import { loadAdminSecurity } from '#server/pages/admin.ts';
import { t } from '#lib/i18n.ts';
import { loadShell } from '#server/shell.ts';

export default function AdminSecurityPage({ params, url }: PageProps<{ teamId?: string }>) @{
	const search = computed(() => url.search);
	const shell = computed(async () => loadShell('/admin/security', ''));
	const view = computed(async () => loadAdminSecurity());
	@try {
		<Shell shell={shell}>
			<title>Security | Admin | Umami</title>
			<SettingsBody inset="8px">
				<PageHeader title={t('label.security')} />
				<div class={card}>
					<div class="flex flex-col gap-4">
						<div class="flex flex-col gap-1"><span class="font-bold">{t('label.two-factor-auth')}</span><span>{t(view.isConfigured ? 'message.two-factor-admin-global-description' : 'message.two-factor-error-not-configured')}</span></div>
						<Switch on={view.globalRequired} label={t('label.two-factor-require-global')} disabled={!view.isConfigured && !view.globalRequired} onChange={(next) => api.post('/admin/2fa/global', { required: next })} />
						<span class="text-sm text-fg-muted" hidden={!view.isConfigured || !view.globalRequired}>{t('message.two-factor-override-note')}</span>
					</div>
				</div>
			</SettingsBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
