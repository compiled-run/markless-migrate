import { computed, element, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import sprite from '../assets/sprite.svg?url';
import { CheckboxField, Field, FormErrors, HoneypotInputs, StatusButton } from '../components/forms.tsrx';
import { Layout } from '../components/layout.tsrx';
import { answer } from '../lib/answer.ts';
import { hasErrors, send, validate, type FieldErrors } from '../lib/forms.ts';
import { load } from '../lib/load.ts';
import { passkeyLogin } from '../lib/passkey.ts';
import { LoginFormSchema } from '../lib/schemas.ts';
import { buttonClass, cn } from '../lib/ui.ts';

/** The original's app/routes/_auth/login.tsx. */
export default function Login({ url, http }: PageProps) @{
	const page = computed(async () => load('login', url));
	if (page.status !== 200 || page.cookies.length) answer(http, page);
	let errors = state<FieldErrors>({});
	let submitted = state(false);
	let status = state<'idle' | 'pending' | 'error'>('idle');
	let passkeyMessage = state('Login with a passkey');
	let passkeyError = state('');
	const form = element<HTMLFormElement | undefined>();

	@try {
		<Layout root={page.root}>
			<div class="flex min-h-full flex-col justify-center pt-20 pb-32">
				<div class="mx-auto w-full max-w-md">
					<div class="flex flex-col gap-3 text-center">
						<h1 class="text-h1">Welcome back!</h1>
						<p class="text-body-md text-muted-foreground">Please enter your details.</p>
					</div>
					<div class="h-16"></div>
					<div>
						<div class="mx-auto w-full max-w-md px-8">
							<form
								el={form}
								id="login-form"
								novalidate
								action={url.search ? `/login${url.search}` : '/login'}
								method="post"
								onFocusOut={() => {
									if (submitted && form) errors = validate(form, LoginFormSchema);
								}}
								onSubmit={async (event) => {
									event.preventDefault();
									submitted = true;
									const target = event.target as HTMLFormElement;
									const found = validate(target, LoginFormSchema);
									errors = found;
									if (hasErrors(found)) return;
									status = 'pending';
									const result = await send(target, event.submitter);
									if (result) {
										errors = result;
										status = hasErrors(result) ? 'error' : 'idle';
										const password = target.elements.namedItem('password') as HTMLInputElement | null;
										if (password) password.value = '';
									}
								}}
							>
								<HoneypotInputs
									nameFieldName={page.root.honeyProps.nameFieldName}
									validFromFieldName={page.root.honeyProps.validFromFieldName ?? null}
									encryptedValidFrom={page.root.honeyProps.encryptedValidFrom ?? ''}
								/>
								<Field form="login-form" name="username" label="Username" errors={errors.username ?? []} inputClass="lowercase" required minlength={3} maxlength={20} autofocus autocomplete="username" />
								<Field form="login-form" name="password" label="Password" type="password" errors={errors.password ?? []} required minlength={6} autocomplete="current-password" />
								<div class="flex justify-between">
									<CheckboxField form="login-form" name="remember" label="Remember me" errors={errors.remember ?? []} />
									<div>
										<a href="/forgot-password" class="text-body-xs font-semibold">Forgot password?</a>
									</div>
								</div>
								<input id="login-form-redirectTo" form="login-form" type="hidden" name="redirectTo" value={page.data?.redirectTo ?? undefined} />
								<FormErrors id="login-form-form-error" errors={errors.form ?? []} />
								<div class="flex items-center justify-between gap-6 pt-3">
									<StatusButton class="w-full" status={status} label="Log in" />
								</div>
							</form>
							<hr class="my-4" />
							<div class="flex flex-col gap-5">
								<form
									onSubmit={async (event) => {
										event.preventDefault();
										passkeyError = '';
										passkeyError = await passkeyLogin((message) => (passkeyMessage = message));
									}}
								>
									<button
										data-slot="button"
										class={buttonClass(undefined, undefined, cn('flex justify-center gap-4', 'w-full'))}
										id="passkey-login-button"
										aria-describedby="passkey-login-button-error"
										type="submit"
									>
										<div>
											<span class="inline-flex items-center gap-1.5">
												<svg class="size-[1em] inline self-center">
													<use href={`${sprite}#passkey`} />
												</svg>
												<span>{passkeyMessage}</span>
											</span>
										</div>
										@if (passkeyError) {
											<div role="status" class="bg-destructive inline-flex size-6 items-center justify-center rounded-full">
												<svg class="size-[1em] inline self-center text-destructive-foreground">
													<title>error</title>
													<use href={`${sprite}#cross-1`} />
												</svg>
											</div>
										}
									</button>
									<div class="mt-2">
										@if (passkeyError) {
											<ul id="passkey-login-button-error" class="flex flex-col gap-1">
												<li class="text-foreground-destructive text-[10px]">{passkeyError}</li>
											</ul>
										}
									</div>
								</form>
							</div>
							<hr class="my-4" />
							<ul class="flex flex-col gap-5">
								<li>
									<form class="flex items-center justify-center gap-2" action="/auth/github" method="post">
										<button data-slot="button" class={buttonClass(undefined, undefined, cn('flex justify-center gap-4', 'w-full'))} type="submit">
											<div>
												<span class="inline-flex items-center gap-1.5">
													<svg class="size-[1em] inline self-center">
														<use href={`${sprite}#github-logo`} />
													</svg>
													<span>{'Login'} with {'GitHub'}</span>
												</span>
											</div>
										</button>
									</form>
								</li>
							</ul>
							<div class="flex items-center justify-center gap-2 pt-6">
								<span class="text-muted-foreground">New here?</span>
								<a href={page.data?.redirectTo ? `/signup?redirectTo=${encodeURIComponent(page.data.redirectTo)}` : '/signup'}>Create an account</a>
							</div>
						</div>
					</div>
				</div>
			</div>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
