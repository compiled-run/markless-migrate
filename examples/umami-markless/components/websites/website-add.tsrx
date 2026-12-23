import { state } from '@markless/core';
import { lucide } from '@markless/ui';
import { api, errorText } from '../../lib/api.ts';
import { check, formValues, required, type Errors } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { toast } from '../../lib/toasts.ts';
import { button } from '../../lib/ui.ts';
import { validDomain } from '../../lib/domain.ts';
import { Dialog } from '../dialog.tsrx';
import { FormError, SubmitButton, TextField } from '../fields.tsrx';

export function WebsiteAdd({ teamId }: { teamId: string }) @{
	let open = state(false);
	let busy = state(false);
	let failed = state('');
	let errors = state<Errors>({});
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const values = formValues(event);
		const wrong = check(values, { name: required, domain: (value) => required(value) || (!validDomain(value) && t('message.invalid-domain')) });
		errors = wrong ?? {};
		if (wrong) return;
		busy = true;
		failed = '';
		try {
			await api.post('/websites', { ...values, teamId: teamId || undefined });
			open = false;
			toast(t('message.saved'));
		} catch (error) {
			failed = errorText(error);
		} finally {
			busy = false;
		}
	};
	<div>
		<button type="button" class={button('primary')} onClick={() => {
			errors = {};
			failed = '';
			open = true;
		}}>
			<span class="flex flex-row items-center gap-2"><lucide.plus class="w-4 h-4" />{t('label.add-website')}</span>
		</button>
		<Dialog title={t('label.add-website')} open={open} onChange={(next) => (open = next)}>
			@if (open) {
				<form class="flex flex-col relative text-sm gap-3" onSubmit={save} novalidate>
					<FormError text={failed} />
					<TextField name="name" label={t('label.name')} test="input-name" error={errors.name ?? ''} />
					<TextField name="domain" label={t('label.domain')} test="input-domain" error={errors.domain ?? ''} />
					<div class="pt-3 flex flex-row justify-end gap-3">
						<button type="button" class={button()} disabled={busy} onClick={() => (open = false)}>{t('label.cancel')}</button>
						<SubmitButton text={t('label.save')} busy={busy} test="button-submit" />
					</div>
				</form>
			}
		</Dialog>
	</div>
}
