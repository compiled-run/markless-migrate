import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { FormError, SubmitButton, TextField } from '#components/fields.tsrx';
import { LogoIcon } from '#components/icons.tsrx';
import { CodeField } from '#components/two-factor/code-field.tsrx';
import { errorText } from '#lib/api.ts';
import { focusWhen } from '#lib/behaviors.ts';
import { formValues } from '#lib/form.ts';
import { t } from '#lib/i18n.ts';
import { homePage, keepToken, nextPage } from '#lib/session.ts';
import { takePartialToken, verify } from '#lib/two-factor.ts';
import { button } from '#lib/ui.ts';

/** The second step of signing in: a code from the phone, or one of the backup codes. */
export default function TwoFactorLogin() @{
	let partial = state('');
	let byBackup = state(false);
	let code = state('');
	let round = state(0);
	let failed = state('');
	let locked = state('');
	let busy = state(false);
	const send = async (body: { token?: string; backupCode?: string }) => {
		if (busy) return;
		busy = true;
		failed = '';
		try {
			const { token } = await verify(partial, body);
			keepToken(token);
			const next = nextPage();
			await navigate((next === '/' ? homePage() : next) as never);
		} catch (error) {
			const until = (error as { lockedUntil?: string }).lockedUntil;
			if (until) {
				locked = new Date(until).toLocaleTimeString();
				setTimeout(() => (locked = ''), new Date(until).getTime() - Date.now());
			}
			code = '';
			round += 1;
			failed = errorText(error);
			busy = false;
		}
	};
	<div class="bg-surface-raised flex flex-col justify-start items-center" style="padding-top:15vh;height:100vh" attach={takePartialToken} onToken={(event: CustomEvent<string>) => (partial = event.detail)}>
		<title>Two-factor authentication | Umami</title>
		<div class="flex flex-col justify-center items-center gap-6">
			<span class="inline-flex items-center justify-center shrink-0"><LogoIcon look="w-6 h-6" /></span>
			<h2 class="font-semibold tracking-tight text-2xl">umami</h2>
			<div class="flex flex-col gap-4" style="min-width:300px">
				<h2 class="font-semibold tracking-tight text-xl">{t('label.two-factor-login')}</h2>
				<span>{t('message.two-factor-login-description')}</span>
				<span class="text-status-error" hidden={!locked}>{t('message.two-factor-locked-message', { time: locked })}</span>
				<form class="flex flex-col relative text-sm gap-3" style="min-width:300px" novalidate onSubmit={(event: SubmitEvent) => {
					event.preventDefault();
					send(byBackup ? { backupCode: formValues(event).backupCode } : { token: code });
				}}>
					<FormError text={failed} />
					<div class="flex flex-col gap-2" hidden={byBackup}>
						<span class="font-bold">{t('label.two-factor-enter-code')}</span>
						<CodeField round={round} autofocus={true} disabled={!!locked} busy={busy} onChange={(next: string) => {
							if (next === code) return;
							code = next;
							failed = '';
							if (next.length === 6) send({ token: next });
						}} />
					</div>
					<div hidden={!byBackup} attach={focusWhen(byBackup, 'input')}><TextField name="backupCode" label={t('label.two-factor-backup-code')} /></div>
					<div class="pt-3 flex flex-row justify-end gap-3"><SubmitButton text={t('label.two-factor-verify')} busy={busy} disabled={!!locked || (!byBackup && (code.length !== 6 || !!failed))} grow /></div>
				</form>
				<button type="button" class={button('quiet')} onClick={() => (byBackup = !byBackup)}>{byBackup ? t('label.two-factor-login') : t('label.two-factor-use-backup')}</button>
			</div>
		</div>
	</div>
}
