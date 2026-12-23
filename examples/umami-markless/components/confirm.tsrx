import { state } from '@markless/core';
import { errorText } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { button } from '../lib/ui.ts';
import { Dialog } from './dialog.tsrx';
import { FormError, SubmitButton } from './fields.tsrx';

/** Asks before something is done that cannot be taken back. */
export function Confirm({ open, title, message, label, danger = true, onConfirm, onClose }: { open: boolean; title: string; message: string; label: string; danger?: boolean; onConfirm: () => Promise<unknown>; onClose: () => void }) @{
	let busy = state(false);
	let failed = state('');
	const close = () => {
		failed = '';
		onClose();
	};
	<Dialog title={title} open={open} onChange={(next) => next || close()}>
		<form class="flex flex-col relative text-sm gap-3" onSubmit={async (event: SubmitEvent) => {
			event.preventDefault();
			busy = true;
			failed = '';
			try {
				await onConfirm();
				close();
			} catch (error) {
				failed = errorText(error);
			} finally {
				busy = false;
			}
		}}>
			<FormError text={failed} />
			<div class="my-4">{message}</div>
			<div class="pt-3 flex flex-row justify-end gap-3">
				<button type="button" class={button()} onClick={close}>{t('label.cancel')}</button>
				<SubmitButton text={label} busy={busy} variant={danger ? 'danger' : 'primary'} />
			</div>
		</form>
	</Dialog>
}
