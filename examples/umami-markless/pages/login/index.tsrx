import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { FormError, PasswordField, SubmitButton, TextField } from '../../components/fields.tsrx';
import { LogoIcon } from '../../components/icons.tsrx';
import { api, errorText } from '../../lib/api.ts';
import { check, formValues, required, type Errors } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { homePage, keepToken, nextPage } from '../../lib/session.ts';
import { resumeSignIn } from '../../lib/sign-in.ts';

export default function Login() @{
	let busy = state(false);
	let failed = state('');
	let errors = state<Errors>({});
	const submit = async (event: SubmitEvent) => {
		event.preventDefault();
		const values = formValues(event);
		const wrong = check(values, { username: required, password: required });
		errors = wrong ?? {};
		if (wrong) return;
		busy = true;
		failed = '';
		try {
			const answer = await api.post('/auth/login', values);
			if (answer.requiresTwoFactor) {
				sessionStorage.setItem('umami.partial-token', answer.partialToken);
				await navigate('/login/two-factor');
				return;
			}
			keepToken(answer.token);
			const next = nextPage();
			await navigate((next === '/' ? homePage() : next) as never);
		} catch (error) {
			failed = errorText(error);
			busy = false;
		}
	};
	<div class="bg-surface-raised flex flex-col justify-start items-center" style="padding-top:15vh;height:100vh" attach={resumeSignIn}>
		<title>Login | Umami</title>
		<div class="flex flex-col justify-center items-center gap-6">
			<span class="inline-flex items-center justify-center shrink-0"><LogoIcon look="w-6 h-6" /></span>
			<h2 class="font-semibold tracking-tight text-2xl">umami</h2>
			<form class="flex flex-col relative text-sm gap-3" style="min-width:300px" onSubmit={submit} novalidate>
				<FormError text={failed} />
				<TextField name="username" label={t('label.username')} test="input-username" autocomplete="username" autofocus error={errors.username ?? ''} />
				<PasswordField name="password" label={t('label.password')} test="input-password" error={errors.password ?? ''} />
				<div class="pt-3 flex flex-row justify-end gap-3"><SubmitButton text={t('label.login')} busy={busy} grow test="button-submit" /></div>
			</form>
		</div>
	</div>
}
