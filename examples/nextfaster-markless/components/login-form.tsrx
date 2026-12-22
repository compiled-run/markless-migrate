import { state } from '@markless/core';
import { enter, type Credentials } from '../lib/api.ts';
import { fieldClass, ghostButton, solidButton } from '../lib/ui.ts';
import { visitor } from '../lib/visitor.tsrx';

export function LoginForm({ onEntered }: { readonly onEntered?: () => void }) @{
	const me = visitor();
	let pending = state(false);
	let error = state('');

	<form
		class="flex flex-col space-y-6"
		method="post"
		action="/api/sign-in"
		onSubmit={async (event) => {
			event.preventDefault();
			const fields = new FormData(event.currentTarget);
			const how: Credentials = event.submitter?.getAttribute('data-how') === 'sign-up' ? 'sign-up' : 'sign-in';
			pending = true;
			try {
				const answer = await enter(how, String(fields.get('username')), String(fields.get('password')));
				if (answer.error === undefined) {
					error = '';
					me.learn(answer);
					onEntered?.();
				} else error = answer.error;
			} catch {
				error = 'Something went wrong. Please try again.';
			} finally {
				pending = false;
			}
		}}
	>
		<div class="flex flex-col gap-4">
			<div class="mt-1">
				<input id="username" name="username" aria-label="Username" type="text" autocapitalize="off" autocomplete="username" spellcheck="false" required maxlength="50" class={fieldClass} placeholder="Username" />
			</div>
			<div>
				<div class="mt-1">
					<input id="password" name="password" aria-label="Password" type="password" required maxlength="100" class={fieldClass} placeholder="Password" />
				</div>
			</div>
			<button type="submit" data-how="sign-in" class={solidButton} disabled={pending}>Log in</button>
			<button type="submit" data-how="sign-up" formaction="/api/sign-up" class={ghostButton} disabled={pending}>Create login</button>
		</div>
		@if (error) {
			<div class="text-sm text-red-500">{error}</div>
		}
	</form>
}
