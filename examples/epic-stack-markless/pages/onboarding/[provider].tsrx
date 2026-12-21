import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { CheckboxField, FormErrors, StatusButton, ValueField } from '../../components/forms.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { answer } from '../../lib/answer.ts';
import { revalidate, submitForm, type FieldErrors } from '../../lib/forms.ts';
import { pageData } from '../../server/page-data.ts';
import { onboardingProviderLoader } from '../../server/github.ts';
import { OnboardingProviderSchema } from '../../lib/schemas.ts';

/** The original's app/routes/_auth/onboarding/$provider.tsx: a new account from a GitHub profile. */
export default function OnboardingProvider({ url, params, http }: PageProps<{ provider: string }>) @{
	const page = computed(async () => pageData(onboardingProviderLoader, url, params));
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
						id="onboarding-provider-form"
						novalidate
						action={`/onboarding/${page.params.provider ?? ''}${url.search}`}
						method="post"
						onFocusOut={(event) => {
							const found = revalidate(event, OnboardingProviderSchema, errors);
							if (found) errors = found;
						}}
						onSubmit={(event) =>
							submitForm(event, OnboardingProviderSchema, (next) => {
								errors = next.errors;
								status = next.status;
							})}
					>
						@if (page.data?.imageUrl) {
							<div class="mb-4 flex flex-col items-center justify-center gap-4">
								<img src={page.data.imageUrl} alt="Profile" class="size-24 rounded-full" />
								<p class="text-body-sm text-muted-foreground">You can change your photo later</p>
							</div>
						}
						<ValueField form="onboarding-provider-form" name="username" label="Username" errors={errors.username ?? []} inputClass="lowercase" required minlength={3} maxlength={20} autocomplete="username" value={page.data?.username ?? ''} />
						<ValueField form="onboarding-provider-form" name="name" label="Name" errors={errors.name ?? []} required minlength={3} maxlength={40} autocomplete="name" value={page.data?.name ?? ''} />
						<CheckboxField form="onboarding-provider-form" name="agreeToTermsOfServiceAndPrivacyPolicy" label="Do you agree to our Terms of Service and Privacy Policy?" errors={errors.agreeToTermsOfServiceAndPrivacyPolicy ?? []} required />
						<CheckboxField form="onboarding-provider-form" name="remember" label="Remember me" errors={errors.remember ?? []} />
						@if (page.data?.redirectTo) {
							<input type="hidden" name="redirectTo" value={page.data.redirectTo} />
						}
						<FormErrors id="onboarding-provider-form-form-error" errors={errors.form ?? []} />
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
