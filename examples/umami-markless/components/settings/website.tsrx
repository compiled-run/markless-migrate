import { state } from '@markless/core';
import type { WebsiteSettingsView } from '../../server/pages/website-settings.ts';
import { api, errorText } from '../../lib/api.ts';
import { validDomain } from '../../lib/domain.ts';
import { check, formValues, required, type Errors } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { toast } from '../../lib/toasts.ts';
import { card, label } from '../../lib/ui.ts';
import { FormError, SubmitButton, TextField } from '../fields.tsrx';
import { CopyField } from '../form-fields.tsrx';
import { RecorderForm } from './recorder.tsrx';
import { Shares } from './shares.tsrx';
import { WebsiteData } from './website-data.tsrx';

/** All there is to set about one site. */
export function WebsiteSettings({ site }: { site: WebsiteSettingsView }) @{
	<div class="flex flex-col gap-6">
		<div class={card}><WebsiteForm site={site} /></div>
		<div class={card}>
			<div class="flex flex-col gap-[var(--zen-gap)]">
				<span class={label}>{t('label.tracking-code')}</span>
				<span class="text-sm text-fg-muted">{t('message.tracking-code')}</span>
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
