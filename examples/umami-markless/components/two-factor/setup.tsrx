import { state } from '@markless/core';
import { lucide } from '@markless/ui';
import { api, errorText } from '../../lib/api.ts';
import { onOpen } from '../../lib/behaviors.ts';
import { t } from '../../lib/i18n.ts';
import { saveCodes } from '../../lib/otp.ts';
import { button } from '../../lib/ui.ts';
import { Dialog } from '../dialog.tsrx';
import { FormError } from '../fields.tsrx';
import { CodeField } from './code-field.tsrx';
import { NeededDialog } from './needed-dialog.tsrx';

/** The two steps that turn two-factor sign-in on; `onDone` gets the backup codes. */
export function SetupSteps({ open, needed = false, onDone, onCancel }: { open: boolean; needed?: boolean; onDone: (codes: string[]) => void; onCancel?: () => void }) @{
	let qr = state('');
	let secret = state('');
	let copied = state(false);
	let code = state('');
	let round = state(0);
	let failed = state('');
	let busy = state(false);
	const begin = async () => {
		failed = '';
		code = '';
		round += 1;
		try {
			const { qrCodeDataUrl, manualKey } = await api.post('/2fa/setup/initiate');
			qr = qrCodeDataUrl;
			secret = manualKey;
		} catch (error) {
			failed = errorText(error);
		}
	};
	const confirm = async (token: string) => {
		if (token.length !== 6 || busy) return;
		busy = true;
		failed = '';
		try {
			const { backupCodes } = await api.post('/2fa/setup/confirm', { token });
			onDone(backupCodes);
		} catch (error) {
			code = '';
			round += 1;
			failed = errorText(error);
		} finally {
			busy = false;
		}
	};
	<div class="flex flex-col" style="gap:36px" attach={onOpen(open)} onOpened={begin}>
		<span>{needed ? `${t('message.two-factor-setup-required-description')} ` : ''}{t('message.two-factor-setup-description')}</span>
		<div class="flex flex-col" style="gap:20px">
			<div class="flex flex-col gap-3">
				<div class="flex flex-row items-center gap-3"><span class="step">{t('label.two-factor-step1')}</span><span class="font-bold">{t('label.two-factor-scan-qr')}</span></div>
				<span>{t('message.two-factor-step1-description')}</span>
			</div>
			<div class="p-2 shadow-lg rounded-lg border border-edge" style="width:fit-content">
				<div class="flex flex-row items-center gap-2">
					<img src={qr || undefined} alt="QR code" class="rounded-lg" style="width:33%;aspect-ratio:1" hidden={!qr} />
					<div class="flex flex-col">
						<span class="font-bold">{t('label.two-factor-cant-scan')}</span>
						<div class="flex flex-col gap-2">
							<span class="text-sm">{t('label.two-factor-manual-entry')}</span>
							<code class="text-sm font-medium font-mono bg-surface-sunken rounded p-1">{secret}</code>
							<div>
								<button type="button" class={button('outline')} onClick={() => {
									navigator.clipboard.writeText(secret);
									copied = true;
									setTimeout(() => (copied = false), 2000);
								}}><lucide.copy class="w-4 h-4" />{copied ? t('label.two-factor-code-copied') : t('label.two-factor-copy-code')}</button>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
		<div class="flex flex-col" style="gap:20px">
			<div class="flex flex-col gap-3">
				<div class="flex flex-row items-center gap-3"><span class="step">{t('label.two-factor-step2')}</span><span class="font-bold">{t('label.two-factor-get-code')}</span></div>
				<span>{t('message.two-factor-step2-description')}</span>
			</div>
			<div class="flex flex-col" style="gap:14px">
				<span class="text-sm font-bold">{t('label.two-factor-enter-code')}</span>
				<CodeField round={round} busy={busy} onChange={(next: string) => {
					if (next === code) return;
					code = next;
					failed = '';
					confirm(next);
				}} />
			</div>
		</div>
		<FormError text={failed} />
		<div class="flex flex-row gap-2 justify-end">
			<button type="button" class={button('outline')} hidden={needed} disabled={busy} onClick={() => {
				api.post('/2fa/setup/cancel');
				onCancel?.();
			}}>{t('label.cancel')}</button>
			<button type="button" class={button('primary')} disabled={code.length !== 6 || busy || !!failed} onClick={() => confirm(code)}>{t('label.confirm')}</button>
		</div>
	</div>
}

/** The codes that open an account whose phone is lost, shown this once. */
export function BackupCodes({ codes, onClose }: { codes: readonly string[]; onClose: () => void }) @{
	let kept = state(false);
	<div class="flex flex-col" style="gap:20px">
		<span>{t('message.two-factor-enabled-description')}</span>
		<div class="flex flex-col gap-2">
			<span class="font-bold">{t('label.two-factor-save-backup-codes')}</span>
			<span>{t('message.two-factor-backup-description')}</span>
			<div class="backup-codes">
				@for (const one of codes; key one) {
					<code>{one}</code>
				}
			</div>
			<div class="flex flex-row"><button type="button" class={button('outline')} onClick={() => saveCodes([t('label.two-factor-backup-file-title'), t('message.two-factor-backup-codes-once'), '', ...codes])}>{t('label.two-factor-download-codes')}</button></div>
		</div>
		<label class="flex flex-row items-center gap-2"><input type="checkbox" id="saved-codes" checked={kept} onChange={(event: Event) => (kept = (event.currentTarget as HTMLInputElement).checked)} /><span>{t('label.two-factor-saved-codes')}</span></label>
		<div class="flex flex-row justify-end"><button type="button" class={button('primary')} disabled={!kept} onClick={() => {
			kept = false;
			onClose();
		}}>{t('label.close')}</button></div>
	</div>
}

/** Turning it on by choice, from the security page. */
export function SetupDialog({ open, onClose }: { open: boolean; onClose: () => void }) @{
	let codes = state<string[]>([]);
	<div>
		<Dialog small title={t('label.two-factor-setup-title')} width="min(700px, 95vw)" open={open && codes.length === 0} onChange={(next) => next || codes.length > 0 || onClose()}>
			<SetupSteps open={open} onDone={(given: string[]) => (codes = given)} onCancel={onClose} />
		</Dialog>
		<Dialog small title={t('label.two-factor-success-title')} width="min(620px, 95vw)" open={codes.length > 0} onChange={(next) => next || (codes = [])}>
			<BackupCodes codes={codes} onClose={() => {
				codes = [];
				onClose();
			}} />
		</Dialog>
	</div>
}

/** Turning it on because this installation, a team or an administrator asks for it: there is no way around it. */
export function NeededSetup({ onClose }: { onClose: () => void }) @{
	let codes = state<string[]>([]);
	<div>
		<NeededDialog title={t('label.two-factor-setup-title')} width="min(700px, 95vw)" hidden={codes.length > 0}><SetupSteps open={true} needed={true} onDone={(given: string[]) => (codes = given)} /></NeededDialog>
		<NeededDialog title={t('label.two-factor-success-title')} width="min(620px, 95vw)" hidden={codes.length === 0}><BackupCodes codes={codes} onClose={onClose} /></NeededDialog>
	</div>
}
