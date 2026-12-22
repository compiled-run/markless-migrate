import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { FormErrors, HoneypotInputs, StatusButton } from '../components/forms.tsrx';
import { Layout } from '../components/layout.tsrx';
import { OTPField } from '../components/otp.tsrx';
import { answer } from '../lib/answer.ts';
import { submitForm, type FieldErrors } from '../lib/forms.ts';
import { load } from '../lib/load.ts';
import { VerifySchema } from '../lib/schemas.ts';

/** The original's app/routes/_auth/verify.tsx: the emailed code, typed or arrived with the link. */
export default function Verify({ url, http }: PageProps) @{
	const page = computed(async () => load('verify', url));
	if (page.status !== 200 || page.cookies.length) answer(http, page);
	let errors = state<FieldErrors>({});
	const typeInvalid = computed(() => Boolean(errors.type?.length));
	const targetInvalid = computed(() => Boolean(errors.target?.length));
	let status = state<'idle' | 'sending' | 'pending' | 'error'>('idle');

	@try {
		<Layout root={page.root}>
			<main class="container flex flex-col justify-center pt-20 pb-32">
				<div class="text-center">
					@if (page.data?.type === '2fa') {
						<>
							<h1 class="text-h1">Check your 2FA app</h1>
							<p class="text-body-md text-muted-foreground mt-3">Please enter your 2FA code to verify your identity.</p>
						</>
					} @else if (page.data?.type === 'onboarding' || page.data?.type === 'reset-password' || page.data?.type === 'change-email') {
						<>
							<h1 class="text-h1">Check your email</h1>
							<p class="text-body-md text-muted-foreground mt-3">We've sent you a code to verify your email address.</p>
						</>
					} @else {
						<>Invalid Verification Type</>
					}
				</div>
				<div class="h-16"></div>
				<div class="mx-auto flex w-72 max-w-full flex-col justify-center gap-1">
					<div>
						<FormErrors id="verify-form-form-error" errors={errors.form ?? []} />
					</div>
					<div class="flex w-full gap-2">
						<form
							id="verify-form"
							novalidate
							class="flex-1"
							action={`/verify${url.search}`}
							method="post"
							onSubmit={(event) =>
								submitForm(event, VerifySchema, (next) => {
									errors = next.errors;
									status = next.status;
								})}
						>
							<HoneypotInputs
								nameFieldName={page.root.honeyProps.nameFieldName}
								validFromFieldName={page.root.honeyProps.validFromFieldName ?? null}
								encryptedValidFrom={page.root.honeyProps.encryptedValidFrom ?? ''}
							/>
							<div class="flex items-center justify-center">
								<OTPField form="verify-form" name="code" label="Code" initial={page.data?.code ?? ''} errors={errors.code ?? []} />
							</div>
							<input required id="verify-form-type" aria-invalid={typeInvalid ? 'true' : undefined} aria-describedby={typeInvalid ? 'verify-form-type-error' : undefined} form="verify-form" type="hidden" pattern="onboarding|reset\x2dpassword|change\x2demail|2fa" name="type" value={page.data?.type ?? undefined} />
							<input required id="verify-form-target" aria-invalid={targetInvalid ? 'true' : undefined} aria-describedby={targetInvalid ? 'verify-form-target-error' : undefined} form="verify-form" type="hidden" name="target" value={page.data?.target ?? undefined} />
							<input id="verify-form-redirectTo" form="verify-form" type="hidden" name="redirectTo" value={page.data?.redirectTo ?? undefined} />
							<StatusButton class="w-full" status={status} disables label="Submit" />
						</form>
					</div>
				</div>
			</main>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
