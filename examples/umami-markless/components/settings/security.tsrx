import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { SecurityView } from '../../server/pages/settings.ts';
import { t } from '../../lib/i18n.ts';
import { button, card } from '../../lib/ui.ts';
import { Dialog } from '../dialog.tsrx';
import { Switch } from '../form-fields.tsrx';
import { PageHeader } from '../page.tsrx';
import { PasswordForm } from '../password-form.tsrx';
import { DisableDialog } from '../two-factor/disable.tsrx';
import { SetupDialog } from '../two-factor/setup.tsrx';

/** /settings/security: one's password, and a second step at sign-in. */
export function Security({ security }: { security: SecurityView }) @{
	let changing = state(false);
	let starting = state(false);
	let stopping = state(false);
	// Named, or the switch's handler keeps the value of the first load (finding 34).
	const enabled = computed(() => security.isEnabled);
	const locked = computed(() => security.isEnabled && security.isRequired);
	<div class="flex flex-col gap-6">
		<PageHeader title={t('label.security')} />
		<div class={card}>
			<div class="flex flex-col gap-4">
				<span class="text-sm font-bold">{t('label.password')}</span>
				<div class="flex flex-row"><button type="button" class={button()} onClick={() => (changing = true)}><lucide.lockkeyhole class="w-4 h-4" />{t('label.change-password')}</button></div>
			</div>
		</div>
		<div class={card}>
			<div class="flex flex-col gap-4">
				<div class="flex flex-row items-center gap-3"><span class="text-sm font-bold">{t('label.two-factor-auth')}</span><span class="badge" data-look={security.isEnabled ? 'good' : ''}>{t(security.isEnabled ? 'label.two-factor-active' : 'label.two-factor-status-not-configured')}</span></div>
				<span class="text-sm">{t(!security.isConfigured ? 'message.two-factor-error-not-configured' : security.isEnabled ? 'message.two-factor-active-description' : 'message.two-factor-user-description')}</span>
				<div hidden={!security.isConfigured}><Switch on={enabled} label={t('label.two-factor-enable')} disabled={locked} title={locked ? t('message.two-factor-required-message') : undefined} onChange={(next) => {
					if (next) starting = true;
					else stopping = true;
				}} /></div>
				<span class="text-sm text-fg-muted" hidden={!locked}>{t('message.two-factor-required-message')}</span>
			</div>
		</div>
		<Dialog small title={t('label.change-password')} open={changing} onChange={(next) => (changing = next)}><PasswordForm open={changing} onDone={() => (changing = false)} onCancel={() => (changing = false)} /></Dialog>
		<SetupDialog open={starting} onClose={() => (starting = false)} />
		<DisableDialog open={stopping} onClose={() => (stopping = false)} />
	</div>
}
