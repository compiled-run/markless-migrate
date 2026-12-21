import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Field, FormErrors, StatusButton } from '../components/forms.tsrx';
import { Layout } from '../components/layout.tsrx';
import { answer } from '../lib/answer.ts';
import { revalidate, submitForm, type FieldErrors } from '../lib/forms.ts';
import { pageData } from '../server/page-data.ts';
import { resetPasswordLoader } from '../server/pages/auth.ts';
import { ResetPasswordSchema } from '../lib/schemas.ts';

/** The original's app/routes/_auth/reset-password.tsx. */
export default function ResetPassword({ url, http }: PageProps) @{
	const page = computed(async () => pageData(resetPasswordLoader, url));
	if (page.status !== 200 || page.cookies.length) answer(http.response, page);
	let errors = state<FieldErrors>({});
	let status = state<'idle' | 'pending' | 'error'>('idle');

	@try {
		<Layout root={page.root}>
			<div class="container flex flex-col justify-center pt-20 pb-32">
				<div class="text-center">
					<h1 class="text-h1">Password Reset</h1>
					<p class="text-body-md text-muted-foreground mt-3">Hi, {page.data?.resetPasswordUsername ?? ''}. No worries. It happens all the time.</p>
				</div>
				<div class="mx-auto mt-16 max-w-sm min-w-full sm:min-w-[368px]">
					<form
						id="reset-password"
						novalidate
						action="/reset-password"
						method="post"
						onFocusOut={(event) => {
							const found = revalidate(event, ResetPasswordSchema, errors);
							if (found) errors = found;
						}}
						onSubmit={(event) =>
							submitForm(event, ResetPasswordSchema, (next) => {
								errors = next.errors;
								status = next.status;
							})}
					>
						<Field form="reset-password" name="password" label="New Password" type="password" errors={errors.password ?? []} required minlength={6} autocomplete="new-password" autofocus />
						<Field form="reset-password" name="confirmPassword" label="Confirm Password" type="password" errors={errors.confirmPassword ?? []} required minlength={6} autocomplete="new-password" />
						<FormErrors id="reset-password-form-error" errors={errors.form ?? []} />
						<StatusButton class="w-full" status={status} label="Reset password" />
					</form>
				</div>
			</div>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
