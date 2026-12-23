// /set-password: src/components/supabase/set-password-page.tsx: from an invite or recovery link (the port's link
// carries `?token=`, the original's Supabase link carries access and refresh tokens): a password and its confirmation;
// Save sets it and signs the user in. Without a token: "Access and refresh tokens are missing".
import { state } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { AuthLayout } from '../components/auth-layout.tsrx';
import { setPassword } from '../lib/data.ts';
import { field } from '../lib/forms.ts';
import { notify, notifyInvalid } from '../lib/notify.ts';
import { button, formLabel, input } from '../lib/ui.ts';

export default function SetPassword({ url }: PageProps) @{
	const token = new URLSearchParams(url.search).get('token') ?? '';
	let loading = state(false);
	let error = state('');
	const submit = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const password = field(form, 'password');
		const confirm = field(form, 'confirmPassword');
		error = !password || !confirm ? 'Required' : password !== confirm ? 'Passwords do not match' : '';
		if (error) return void notifyInvalid();
		loading = true;
		try {
			await setPassword(new URLSearchParams(location.search).get('token') ?? '', password);
			await navigate('/');
		} catch (e) {
			notify((e as Error).message || 'ra.auth.sign_in_error', { type: 'warning' });
		} finally {
			loading = false;
		}
	};

	<AuthLayout>
		@if (!token) {
			<p>Access and refresh tokens are missing</p>
		}
		@if (token) {
			<div class="flex flex-col space-y-2 text-center">
				<h1 class="text-2xl font-semibold tracking-tight">Choose your password</h1>
			</div>
		}
		@if (token) {
			<form class="space-y-8" onSubmit={submit}>
				<div data-slot="form-item" class="grid gap-2" role="group">
					<label data-slot="form-label" class={formLabel()} data-error={error ? 'true' : 'false'} for="set-password"><span>Password<span aria-hidden="true">{'\u2009*'}</span></span></label>
					<input id="set-password" data-slot="form-control" aria-invalid={error ? 'true' : 'false'} class={input()} autocomplete="new-password" type="password" name="password" />
				</div>
				<div data-slot="form-item" class="grid gap-2" role="group">
					<label data-slot="form-label" class={formLabel()} data-error={error ? 'true' : 'false'} for="set-password-confirm"><span>Confirm password<span aria-hidden="true">{'\u2009*'}</span></span></label>
					<input id="set-password-confirm" data-slot="form-control" aria-invalid={error ? 'true' : 'false'} class={input()} type="password" name="confirmPassword" />
					@if (error) {
						<p class="text-sm text-destructive">{error}</p>
					}
				</div>
				<button type="submit" tabindex="0" data-slot="button" class={button('default', 'default', 'cursor-pointer')} disabled={loading} data-disabled={loading ? '' : undefined}>Save</button>
			</form>
		}
	</AuthLayout>
}
