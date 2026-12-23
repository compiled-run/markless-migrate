import { state } from '@markless/core';
import { errorText } from '../lib/api.ts';
import { cleanWhen, formValues } from '../lib/form.ts';
import { t } from '../lib/i18n.ts';
import { button } from '../lib/ui.ts';
import { Dialog } from './dialog.tsrx';
import { FormError, SubmitButton, TextField } from './fields.tsrx';

/** Asks before something is done that cannot be taken back. `<b>` in the message is bold; `typed` is a word to type first. */
export function Confirm({ open, title, message, label, danger = true, typed = '', small = false, width = '400px', onConfirm, onClose }: { open: boolean; title: string; message: string; label: string; danger?: boolean; typed?: string; small?: boolean; width?: string; onConfirm: () => Promise<unknown>; onClose: () => void }) @{
	let busy = state(false);
	let failed = state('');
	let wrong = state('');
	const close = () => {
		failed = '';
		wrong = '';
		onClose();
	};
	<Dialog title={title} width={width} small={small} open={open} onChange={(next) => next || close()}>
		<form class="flex flex-col relative text-sm gap-3" attach={cleanWhen(open)} onSubmit={async (event: SubmitEvent) => {
			event.preventDefault();
			if (typed && formValues(event).confirm !== typed) {
				wrong = t('label.required');
				return;
			}
			busy = true;
			failed = '';
			wrong = '';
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
			<p class={typed ? '' : 'my-4'}>
				@for (const part of message.split(/(<b>.*?<\/b>)/).map((text, at) => ({ at, bold: text.startsWith('<b>'), text: text.replace(/<\/?b>/g, '') })); key part.at) {
					<span class={part.bold ? 'font-bold' : ''}>{part.text}</span>
				}
			</p>
			<div hidden={!typed}><TextField name="confirm" label={t('label.confirm')} error={wrong} /></div>
			<div class="pt-3 flex flex-row justify-end gap-3">
				<button type="button" class={button()} onClick={close}>{t('label.cancel')}</button>
				<SubmitButton text={label} busy={busy} variant={danger ? 'danger' : 'primary'} />
			</div>
		</form>
	</Dialog>
}
