import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { CheckboxField, Field, FormErrors, HoneypotInputs, StatusButton } from '../../components/forms.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { answer } from '../../lib/answer.ts';
import { revalidate, submitForm, type FieldErrors } from '../../lib/forms.ts';
import { pageData } from '../../server/page-data.ts';
import { onboardingLoader } from '../../server/pages/auth.ts';
import { OnboardingSchema } from '../../lib/schemas.ts';

/** The original's app/routes/_auth/onboarding/index.tsx: the new account's details after the email is verified. */
export default function Onboarding({ url, http }: PageProps) @{
	const page = computed(async () => pageData(onboardingLoader, url));
	if (page.status !== 200 || page.cookies.length) answer(http.response, page);
	let errors = state<FieldErrors>({});
	let status = state<'idle' | 'pending' | 'error'>('idle');

	@try {
		<Layout root={page.root}>
			<div class="container flex min-h-full flex-col justify-center pt-20 pb-32">
				<div class="mx-auto w-full max-w-lg">
					<div class="flex flex-col gap-3 text-center">
						<h1 class="text-h1">Welcome aboard {page.data?.email ?? ''}!</h1>
						<p class="text-body-md text-muted-foreground">Please enter your details.</p>
					</div>
					<div class="h-16"></div>
					<form
						class="mx-auto max-w-sm min-w-full sm:min-w-[368px]"
						id="onboarding-form"
						novalidate
						action={url.search ? `/onboarding${url.search}` : '/onboarding'}
						method="post"
						onFocusOut={(event) => {
							const found = revalidate(event, OnboardingSchema, errors);
							if (found) errors = found;
						}}
						onSubmit={(event) =>
							submitForm(event, OnboardingSchema, (next) => {
								errors = next.errors;
								status = next.status;
							})}
					>
						<HoneypotInputs
							nameFieldName={page.root.honeyProps.nameFieldName}
							validFromFieldName={page.root.honeyProps.validFromFieldName ?? null}
							encryptedValidFrom={page.root.honeyProps.encryptedValidFrom ?? ''}
						/>
						<Field form="onboarding-form" name="username" label="Username" errors={errors.username ?? []} inputClass="lowercase" required minlength={3} maxlength={20} autocomplete="username" />
						<Field form="onboarding-form" name="name" label="Name" errors={errors.name ?? []} required minlength={3} maxlength={40} autocomplete="name" />
						<Field form="onboarding-form" name="password" label="Password" type="password" errors={errors.password ?? []} required minlength={6} autocomplete="new-password" />
						<Field form="onboarding-form" name="confirmPassword" label="Confirm Password" type="password" errors={errors.confirmPassword ?? []} required minlength={6} autocomplete="new-password" />
						<CheckboxField form="onboarding-form" name="agreeToTermsOfServiceAndPrivacyPolicy" label="Do you agree to our Terms of Service and Privacy Policy?" errors={errors.agreeToTermsOfServiceAndPrivacyPolicy ?? []} required />
						<CheckboxField form="onboarding-form" name="remember" label="Remember me" errors={errors.remember ?? []} />
						<input id="onboarding-form-redirectTo" form="onboarding-form" type="hidden" name="redirectTo" value={page.data?.redirectTo ?? undefined} />
						<FormErrors id="onboarding-form-form-error" errors={errors.form ?? []} />
						<div class="flex items-center justify-between gap-6">
							<StatusButton class="w-full" status={status} label="Create an account" />
						</div>
					</form>
				</div>
			</div>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
