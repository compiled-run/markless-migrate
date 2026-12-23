import { state } from '@markless/core';
import { api, errorText } from '../../lib/api.ts';
import { cleanWhen, formValues } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { button } from '../../lib/ui.ts';
import { Dialog } from '../dialog.tsrx';
import { FormError, PasswordField, SubmitButton } from '../fields.tsrx';
import { CodeField } from './code-field.tsrx';

export function DisableDialog({ open, onClose }: { open: boolean; onClose: () => void }) @{
	let code = state('');
	let failed = state('');
	let busy = state(false);
	const close = () => {
		code = '';
		failed = '';
		onClose();
	};
	<Dialog small title={t('label.two-factor-disable-title')} width="420px" open={open} onChange={(next) => next || close()}>
		<div class="flex flex-col gap-4">
			<span>{t('message.two-factor-disable-description')}</span>
			<form class="flex flex-col relative text-sm gap-3" novalidate attach={cleanWhen(open)} onInput={() => (failed = '')} onSubmit={async (event: SubmitEvent) => {
				event.preventDefault();
				const { password } = formValues(event);
				busy = true;
				try {
					await api.post('/2fa/disable', { password, token: code });
					close();
				} catch (error) {
					failed = errorText(error);
				} finally {
					busy = false;
				}
			}}>
				<FormError text={failed} />
				<PasswordField name="password" label={t('label.password')} />
				<div class="flex flex-col gap-1"><span class="text-sm">{t('label.two-factor-enter-code')}</span><CodeField round={0} disabled={busy} onChange={(next: string) => (code = next)} /></div>
				<div class="pt-3 flex flex-row justify-end gap-3">
					<button type="button" class={button('outline')} disabled={busy} onClick={close}>{t('label.cancel')}</button>
					<SubmitButton text={t('label.two-factor-disable')} variant="danger" busy={busy} disabled={code.length !== 6 || !!failed} />
				</div>
			</form>
		</div>
	</Dialog>
}
