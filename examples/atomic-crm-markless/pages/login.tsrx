// /login: the original's StartPage → LoginPage (acrm/login, admin/login-page.tsx). A signed-out visitor lands here;
// while no user exists the middleware sends them to /sign-up, as StartPage does.
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { login } from '../lib/data.ts';
import { DARK_MODE_LOGO } from '../lib/logos.ts';
import { notify } from '../lib/notify.ts';
import { button, formLabel, input } from '../lib/ui.ts';
import { Toaster } from '../components/toaster.tsrx';

export default function Login() @{
	let loading = state(false);
	let emailError = state('');
	let passwordError = state('');
	const submit = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const email = (form.elements.namedItem('email') as HTMLInputElement).value;
		const password = (form.elements.namedItem('password') as HTMLInputElement).value;
		emailError = email ? '' : 'Required';
		passwordError = password ? '' : 'Required';
		if (!email || !password) return;
		loading = true;
		try {
			await login(email, password);
			await navigate('/');
		} catch (error) {
			notify((error as Error).message || 'ra.auth.sign_in_error', { type: 'error' });
		} finally {
			loading = false;
		}
	};

	<div id="root">
		<div class="min-h-screen flex">
			<div class="relative grid w-full lg:grid-cols-2">
				<div class="relative hidden h-full flex-col bg-muted p-10 text-white dark:border-r lg:flex">
					<div class="absolute inset-0 bg-zinc-900"></div>
					<div class="relative z-20 flex items-center text-lg font-medium">
						<img class="h-6 mr-2" alt="Atomic CRM" src={DARK_MODE_LOGO} />
						Atomic CRM
					</div>
				</div>
				<div class="flex flex-col justify-center w-full p-4 lg:p-8">
					<div class="w-full space-y-6 lg:mx-auto lg:w-[350px]">
						<div class="text-center">
							<h1 class="text-2xl font-semibold tracking-tight">Sign in</h1>
						</div>
						<form class="space-y-8" onSubmit={submit}>
							<div data-slot="form-item" class="grid gap-2" role="group">
								<label data-slot="form-label" class={formLabel()} data-error={emailError ? 'true' : 'false'} for="_r_0_">
									<span>Email<span aria-hidden="true">{'\u2009*'}</span></span>
								</label>
								<input id="_r_0_" data-slot="form-control" aria-describedby="_r_0_-description" aria-invalid={emailError ? 'true' : 'false'} class={input()} type="email" value="" name="email" />
								@if (emailError) {
									<p data-slot="form-message" id="_r_0_-message" class="text-sm text-destructive">{emailError}</p>
								}
							</div>
							<div data-slot="form-item" class="grid gap-2" role="group">
								<label data-slot="form-label" class={formLabel()} data-error={passwordError ? 'true' : 'false'} for="_r_2_">
									<span>Password<span aria-hidden="true">{'\u2009*'}</span></span>
								</label>
								<input id="_r_2_" data-slot="form-control" aria-describedby="_r_2_-description" aria-invalid={passwordError ? 'true' : 'false'} class={input()} type="password" value="" name="password" />
								@if (passwordError) {
									<p data-slot="form-message" id="_r_2_-message" class="text-sm text-destructive">{passwordError}</p>
								}
							</div>
							<div class="flex flex-col gap-4">
								<button type="submit" tabindex="0" data-slot="button" class={button('default', 'default', 'cursor-pointer')} disabled={loading}>Sign in</button>
							</div>
						</form>
						<a class="block text-sm text-center hover:underline" href="/forgot-password">Forgot password?</a>
					</div>
				</div>
			</div>
			<Toaster />
		</div>
	</div>
}
