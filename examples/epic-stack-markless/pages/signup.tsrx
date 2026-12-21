import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Field, FormErrors, HoneypotInputs, StatusButton } from '../components/forms.tsrx';
import { GitHubButton } from '../components/github-button.tsrx';
import { Layout } from '../components/layout.tsrx';
import { answer } from '../lib/answer.ts';
import { revalidate, submitForm, type FieldErrors } from '../lib/forms.ts';
import { pageData } from '../server/page-data.ts';
import { signupLoader } from '../server/pages/auth.ts';
import { SignupSchema } from '../lib/schemas.ts';

/** The original's app/routes/_auth/signup.tsx. */
export default function Signup({ url, http }: PageProps) @{
	const page = computed(async () => pageData(signupLoader, url));
	if (page.status !== 200 || page.cookies.length) answer(http.response, page);
	let errors = state<FieldErrors>({});
	let status = state<'idle' | 'pending' | 'error'>('idle');

	@try {
		<Layout root={page.root}>
			<div class="container flex flex-col justify-center pt-20 pb-32">
				<div class="text-center">
					<h1 class="text-h1">Let's start your journey!</h1>
					<p class="text-body-md text-muted-foreground mt-3">Please enter your email.</p>
				</div>
				<div class="mx-auto mt-16 max-w-sm min-w-full sm:min-w-[368px]">
					<form
						id="signup-form"
						novalidate
						action={url.search ? `/signup${url.search}` : '/signup'}
						method="post"
						onFocusOut={(event) => {
							const found = revalidate(event, SignupSchema, errors);
							if (found) errors = found;
						}}
						onSubmit={(event) =>
							submitForm(event, SignupSchema, (next) => {
								errors = next.errors;
								status = next.status;
							})}
					>
						<HoneypotInputs
							nameFieldName={page.root.honeyProps.nameFieldName}
							validFromFieldName={page.root.honeyProps.validFromFieldName ?? null}
							encryptedValidFrom={page.root.honeyProps.encryptedValidFrom ?? ''}
						/>
						<Field form="signup-form" name="email" label="Email" type="email" errors={errors.email ?? []} required minlength={3} maxlength={100} autofocus autocomplete="email" />
						<FormErrors id="signup-form-form-error" errors={errors.form ?? []} />
						<StatusButton class="w-full" status={status} label="Submit" />
					</form>
					<ul class="flex flex-col gap-4 py-4">
						<hr />
						<li>
							<GitHubButton type="Signup" redirectTo={page.data?.redirectTo ?? ''} />
						</li>
					</ul>
				</div>
			</div>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
