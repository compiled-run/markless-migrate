import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Field, FormErrors, HoneypotInputs, StatusButton } from '../components/forms.tsrx';
import { Layout } from '../components/layout.tsrx';
import { answer } from '../lib/answer.ts';
import { revalidate, submitForm, type FieldErrors } from '../lib/forms.ts';
import { pageData } from '../server/page-data.ts';
import { forgotPasswordLoader } from '../server/pages/auth.ts';
import { ForgotPasswordSchema } from '../lib/schemas.ts';

/** The original's app/routes/_auth/forgot-password.tsx. */
export default function ForgotPassword({ url, http }: PageProps) @{
	const page = computed(async () => pageData(forgotPasswordLoader, url));
	if (page.status !== 200 || page.cookies.length) answer(http.response, page);
	let errors = state<FieldErrors>({});
	let status = state<'idle' | 'pending' | 'error'>('idle');

	@try {
		<Layout root={page.root}>
			<div class="container pt-20 pb-32">
				<div class="flex flex-col justify-center">
					<div class="text-center">
						<h1 class="text-h1">Forgot Password</h1>
						<p class="text-body-md text-muted-foreground mt-3">No worries, we'll send you reset instructions.</p>
					</div>
					<div class="mx-auto mt-16 max-w-sm min-w-full sm:min-w-[368px]">
						<form
							id="forgot-password-form"
							novalidate
							action="/forgot-password"
							method="post"
							onFocusOut={(event) => {
								const found = revalidate(event, ForgotPasswordSchema, errors);
								if (found) errors = found;
							}}
							onSubmit={(event) =>
								submitForm(event, ForgotPasswordSchema, (next) => {
									errors = next.errors;
									status = next.status;
								})}
						>
							<HoneypotInputs
								nameFieldName={page.root.honeyProps.nameFieldName}
								validFromFieldName={page.root.honeyProps.validFromFieldName ?? null}
								encryptedValidFrom={page.root.honeyProps.encryptedValidFrom ?? ''}
							/>
							<div>
								<Field form="forgot-password-form" name="usernameOrEmail" label="Username or Email" errors={errors.usernameOrEmail ?? []} autofocus required minlength={3} />
							</div>
							<FormErrors id="forgot-password-form-form-error" errors={errors.form ?? []} />
							<div class="mt-6">
								<StatusButton class="w-full" status={status} label="Recover password" />
							</div>
						</form>
						<a href="/login" class="text-body-sm mt-11 text-center font-bold">Back to Login</a>
					</div>
				</div>
			</div>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
