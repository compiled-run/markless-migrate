// /sign-up: acrm/login/SignupPage.tsx. Only while no user exists (the middleware sends everyone else to /login):
// the first user's account, which becomes the administrator; then signed in, on to the dashboard.
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { Toaster } from '../../components/toaster.tsrx';
import { signUp } from '../../lib/data.ts';
import { field } from '../../lib/forms.ts';
import { DARK_MODE_LOGO } from '../../lib/logos.ts';
import { notify } from '../../lib/notify.ts';
import { button, input, label } from '../../lib/ui.ts';

export default function SignUp() @{
	let valid = state(false);
	let pending = state(false);
	const check = (event: Event) => {
		const form = (event.target as HTMLElement).closest('form') as HTMLFormElement;
		valid = ['first_name', 'last_name', 'email', 'password'].every((name) => field(form, name).trim() !== '');
	};
	const submit = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		pending = true;
		try {
			await signUp({ first_name: field(form, 'first_name'), last_name: field(form, 'last_name'), email: field(form, 'email'), password: field(form, 'password') });
			notify('crm.auth.signup.initial_user_created');
			await navigate('/');
		} catch (error) {
			notify((error as Error).message);
		} finally {
			pending = false;
		}
	};

	<div id="root">
		<div class="h-screen p-8">
			<div class="flex items-center gap-4">
				<img src={DARK_MODE_LOGO} alt="Atomic CRM" width="24" class="filter brightness-0 dark:invert" />
				<h1 class="text-xl font-semibold">Atomic CRM</h1>
			</div>
			<div class="h-full">
				<div class="max-w-sm mx-auto h-full flex flex-col justify-center gap-4">
					<h1 class="text-2xl font-bold mb-4">Welcome to Atomic CRM</h1>
					<p class="text-base mb-4">Create the first user account to complete the setup.</p>
					<form class="space-y-4" onSubmit={submit} onInput={check}>
						<div class="flex flex-col gap-2">
							<label data-slot="label" class={label()} for="first_name">First name</label>
							<input data-slot="input" class={input()} name="first_name" id="first_name" type="text" required="" />
						</div>
						<div class="flex flex-col gap-2">
							<label data-slot="label" class={label()} for="last_name">Last name</label>
							<input data-slot="input" class={input()} name="last_name" id="last_name" type="text" required="" />
						</div>
						<div class="flex flex-col gap-2">
							<label data-slot="label" class={label()} for="email">Email</label>
							<input data-slot="input" class={input()} name="email" id="email" type="email" required="" />
						</div>
						<div class="flex flex-col gap-2">
							<label data-slot="label" class={label()} for="password">Password</label>
							<input data-slot="input" class={input()} name="password" id="password" type="password" required="" />
						</div>
						<div class="flex flex-col gap-4 justify-between items-center mt-8">
							<button type="submit" tabindex="0" data-slot="button" disabled={!valid || pending} class={button('default', 'default', 'w-full')}>{pending ? 'Creating...' : 'Create account'}</button>
						</div>
					</form>
				</div>
			</div>
			<Toaster />
		</div>
	</div>
}
