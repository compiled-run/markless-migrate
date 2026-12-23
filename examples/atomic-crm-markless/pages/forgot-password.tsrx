// /forgot-password: src/components/supabase/forgot-password-page.tsx: an email; "Reset password" asks for the
// recovery email and goes to /login?passwordRecoveryEmailSent=1.
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { AuthLayout } from '../components/auth-layout.tsrx';
import { recoverPassword } from '../lib/data.ts';
import { field } from '../lib/forms.ts';
import { notify, notifyInvalid } from '../lib/notify.ts';
import { button, formLabel, input } from '../lib/ui.ts';

export default function ForgotPassword() @{
	let loading = state(false);
	let error = state(false);
	const submit = async (event: SubmitEvent) => {
		event.preventDefault();
		const email = field(event.target as HTMLFormElement, 'email');
		error = !email;
		if (!email) return void notifyInvalid();
		loading = true;
		try {
			await recoverPassword(email);
			await navigate('/login?passwordRecoveryEmailSent=1');
		} catch (e) {
			notify((e as Error).message || 'ra.auth.sign_in_error', { type: 'warning' });
		} finally {
			loading = false;
		}
	};

	<AuthLayout>
		<div class="flex flex-col space-y-2 text-center">
			<h1 class="text-2xl font-semibold tracking-tight">Forgot password?</h1>
			<p>Enter your email for instructions.</p>
		</div>
		<form class="space-y-8" onSubmit={submit}>
			<div data-slot="form-item" class="grid gap-2" role="group">
				<label data-slot="form-label" class={formLabel()} data-error={error ? 'true' : 'false'} for="forgot-email"><span>Email<span aria-hidden="true">{'\u2009*'}</span></span></label>
				<input id="forgot-email" data-slot="form-control" aria-invalid={error ? 'true' : 'false'} class={input()} autocomplete="email" name="email" />
				@if (error) {
					<p class="text-sm text-destructive">Required</p>
				}
			</div>
			<button type="submit" tabindex="0" data-slot="button" class={button('default', 'default', 'cursor-pointer')} disabled={loading} data-disabled={loading ? '' : undefined}>Reset Password</button>
		</form>
	</AuthLayout>
}
