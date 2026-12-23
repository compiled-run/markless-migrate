import { state } from '@markless/core';
import { navigate } from '@markless/router';
import type { WebsiteSettingsView } from '../../server/pages/website-settings.ts';
import { api, errorText } from '../../lib/api.ts';
import { validDomain } from '../../lib/domain.ts';
import { check, cleanWhen, formValues, required, type Errors } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { toast } from '../../lib/toasts.ts';
import { button, card, label } from '../../lib/ui.ts';
import { ActionRow } from '../action-row.tsrx';
import { Confirm } from '../confirm.tsrx';
import { Dialog } from '../dialog.tsrx';
import { FormError, SubmitButton, TextField } from '../fields.tsrx';
import { CopyField, SelectField } from '../form-fields.tsrx';
import { RecorderForm } from './recorder.tsrx';
import { Shares } from './shares.tsrx';

/** All there is to set about one site. */
export function WebsiteSettings({ site }: { site: WebsiteSettingsView }) @{
	<div class="flex flex-col gap-6">
		<div class={card}><WebsiteForm site={site} /></div>
		<div class={card}>
			<div class="flex flex-col gap-[var(--zen-gap)]">
				<span class={label}>{t('label.tracking-code')}</span>
				<span class="text-fg-muted">{t('message.tracking-code')}</span>
				<CopyField name="tracking-code" value={site.code} area />
			</div>
		</div>
		<div class={card}><RecorderForm websiteId={site.id} code={site.recorderCode} saved={site.recorder} /></div>
		<div class={card}><Shares websiteId={site.id} shares={site.shares} /></div>
		<div class={card}><WebsiteData site={site} /></div>
	</div>
}

function WebsiteForm({ site }: { site: WebsiteSettingsView }) @{
	let errors = state<Errors>({});
	let failed = state('');
	let busy = state(false);
	<form class="flex flex-col relative text-sm gap-3" novalidate onSubmit={async (event: SubmitEvent) => {
		event.preventDefault();
		const { name, domain } = formValues(event);
		const wrong = check({ name, domain }, { name: required, domain: (value) => required(value) || (!validDomain(value) && t('message.invalid-domain')) });
		errors = wrong ?? {};
		if (wrong) return;
		busy = true;
		failed = '';
		try {
			await api.post(`/websites/${site.id}`, { name, domain });
			toast(t('message.saved'));
		} catch (error) {
			failed = errorText(error);
		} finally {
			busy = false;
		}
	}}>
		<FormError text={failed} />
		<CopyField name="id" label={t('label.website-id')} value={site.id} test="text-field-websiteId" />
		<TextField name="name" label={t('label.name')} test="input-name" value={site.name} error={errors.name ?? ''} />
		<TextField name="domain" label={t('label.domain')} test="input-domain" value={site.domain} error={errors.domain ?? ''} />
		<div class="pt-3 flex flex-row justify-end gap-3"><SubmitButton text={t('label.save')} busy={busy} test="button-submit" /></div>
	</form>
}

function WebsiteData({ site }: { site: WebsiteSettingsView }) @{
	let moving = state(false);
	let resetting = state(false);
	let deleting = state(false);
	let team = state('');
	let failed = state('');
	const move = async () => {
		await api.post(`/websites/${site.id}/transfer`, site.isTeamSite ? { userId: site.me } : { teamId: team });
		void navigate(site.list as never);
	};
	<div class="flex flex-col gap-6">
		<div hidden={site.isAdminPage}><ActionRow label={t('label.transfer-website')} text={t('message.transfer-website')}><button type="button" class={button()} disabled={!site.canTransfer} onClick={() => (moving = true)}>{t('label.transfer')}</button></ActionRow></div>
		<ActionRow label={t('label.reset-website')} text={t('message.reset-website-warning')}><button type="button" class={button()} onClick={() => (resetting = true)}>{t('label.reset')}</button></ActionRow>
		<ActionRow label={t('label.delete-website')} text={t('message.delete-website-warning')}><button type="button" class={button('danger')} data-test="button-delete" onClick={() => (deleting = true)}>{t('label.delete')}</button></ActionRow>
		@if (site.isTeamSite) {
			<Confirm title={t('label.transfer-website')} label={t('label.transfer')} danger={false} open={moving} message={t('message.transfer-team-website-to-user')} onConfirm={move} onClose={() => (moving = false)} />
		} @else {
			<Dialog title={t('label.transfer-website')} open={moving} onChange={(next) => (moving = next)}>
				<form class="flex flex-col relative text-sm gap-3" attach={cleanWhen(moving)} onReset={() => (team = '')} onSubmit={async (event: SubmitEvent) => {
					event.preventDefault();
					failed = '';
					try {
						await move();
						moving = false;
					} catch (error) {
						failed = errorText(error);
					}
				}}>
					<FormError text={failed} />
					<span>{t('message.transfer-user-website-to-team')}</span>
					<SelectField name="teamId" label="" options={site.teams} onPick={(next) => (team = next)} />
					<div class="pt-3 flex flex-row justify-end gap-3">
						<button type="button" class={button()} onClick={() => (moving = false)}>{t('label.cancel')}</button>
						<SubmitButton text={t('label.transfer')} disabled={!team} />
					</div>
				</form>
			</Dialog>
		}
		<Confirm title={t('label.reset-website')} label={t('label.reset')} danger={false} typed="RESET" open={resetting} message={t('message.action-confirmation', { confirmation: 'RESET' })} onConfirm={() => api.post(`/websites/${site.id}/reset`)} onClose={() => (resetting = false)} />
		<Confirm title={t('label.delete-website')} label={t('label.delete')} typed="DELETE" open={deleting} message={t('message.action-confirmation', { confirmation: 'DELETE' })} onConfirm={async () => {
			await api.remove(`/websites/${site.id}`);
			void navigate(site.list as never);
		}} onClose={() => (deleting = false)} />
	</div>
}
