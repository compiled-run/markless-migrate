import { state } from '@markless/core';
import { api, errorText } from '../lib/api.ts';
import { check, cleanWhen, formValues, passwordRule, required, type Errors } from '../lib/form.ts';
import { t } from '../lib/i18n.ts';
import { keepToken } from '../lib/session.ts';
import { toast } from '../lib/toasts.ts';
import { button } from '../lib/ui.ts';
import { FormError, PasswordField, SubmitButton } from './fields.tsrx';

/** Changing one's password. The old sign-in ends with it, so the one that comes back is kept. */
export function PasswordForm({ open, onDone, onCancel }: { open: boolean; onDone: () => void; onCancel?: () => void }) @{
	let errors = state<Errors>({});
	let failed = state('');
	let busy = state(false);
	const forget = () => {
		errors = {};
		failed = '';
	};
	<form class="flex flex-col relative text-sm gap-3" novalidate attach={cleanWhen(open)} onReset={forget} onSubmit={async (event: SubmitEvent) => {
		event.preventDefault();
		const values = formValues(event);
		const wrong = check(values, { currentPassword: required, newPassword: passwordRule(true), confirmPassword: (value) => passwordRule(true)(value) || (value !== values.newPassword && t('message.no-match-password')) });
		errors = wrong ?? {};
		if (wrong) return;
		busy = true;
		failed = '';
		try {
			const { token } = await api.post('/me/password', values);
			if (token) keepToken(token);
			toast(t('message.saved'));
			onDone();
		} catch (error) {
			failed = errorText(error);
		} finally {
			busy = false;
		}
	}}>
		<FormError text={failed} />
		<PasswordField name="currentPassword" label={t('label.current-password')} error={errors.currentPassword ?? ''} />
		<PasswordField name="newPassword" label={t('label.new-password')} autocomplete="new-password" error={errors.newPassword ?? ''} />
		<PasswordField name="confirmPassword" label={t('label.confirm-password')} autocomplete="new-password" error={errors.confirmPassword ?? ''} />
		<div class="pt-3 flex flex-row justify-end gap-3">
			<button type="button" class={button()} hidden={!onCancel} onClick={() => onCancel?.()}>{t('label.cancel')}</button>
			<SubmitButton text={t('label.save')} busy={busy} />
		</div>
	</form>
}
