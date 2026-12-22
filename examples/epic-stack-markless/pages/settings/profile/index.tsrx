import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import sprite from '../../../assets/sprite.svg?url';
import { FormErrors, StatusButton, ValueField } from '../../../components/forms.tsrx';
import { Img } from '../../../components/img.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { SettingsLayout } from '../../../components/settings-layout.tsrx';
import { answer } from '../../../lib/answer.ts';
import { send, spinLater, submitForm, type FieldErrors } from '../../../lib/forms.ts';
import { userImgSrc } from '../../../lib/img.ts';
import { onAgain } from '../../../lib/again.ts';
import { load } from '../../../lib/load.ts';
import { ProfileFormSchema } from '../../../lib/schemas.ts';
import { buttonClass, cn } from '../../../lib/ui.ts';

/** The original's app/routes/settings/profile/index.tsx inside the settings layout. */
export default function ProfileSettings({ url, http }: PageProps) @{
	let reloads = state(0);
	const page = computed(async () => {
		reloads;
		return load('settings', url);
	});
	if (page.status !== 200 || page.cookies.length) answer(http, page);
	let errors = state<FieldErrors>({});
	let status = state<'idle' | 'sending' | 'pending' | 'error' | 'success'>('idle');
	let signOutCheck = state(false);
	let signOutStatus = state<'idle' | 'sending' | 'pending' | 'success'>('idle');
	let deleteCheck = state(false);
	let deleteStatus = state<'idle' | 'sending' | 'pending'>('idle');

	@try {
		<Layout root={page.root}>
			@if (page.data) {
				<SettingsLayout username={page.data.user.username} crumb="" crumbIcon="" crumbPath="">
					<div class="flex flex-col gap-12" attach={() => onAgain(() => reloads++)}>
						<div class="flex justify-center">
							<div class="relative size-52">
								<Img src={userImgSrc(page.data.user.image?.objectKey)} alt={page.data.user.name ?? page.data.user.username} class="h-full w-full rounded-full object-cover" width={832} height={832} aboveFold />
								<a
									title="Change profile photo"
									aria-label="Change profile photo"
									data-slot="button"
									class={buttonClass('outline', undefined, 'absolute top-3 -right-3 flex size-10 items-center justify-center rounded-full p-0')}
									href="/settings/profile/photo"
								>
									<svg class="inline self-center size-4">
										<use href={`${sprite}#camera`} />
									</svg>
								</a>
							</div>
						</div>
						<form
							id="edit-profile"
							novalidate
							action="/settings/profile?index"
							method="post"
							onSubmit={async (event) => {
								await submitForm(
									event,
									ProfileFormSchema,
									(next) => {
										errors = next.errors;
										status = next.status;
									},
									{ fetcher: true },
								);
								if (status === 'idle' && !Object.keys(errors).length) status = 'success';
							}}
						>
							<div class="grid grid-cols-6 gap-x-10">
								<ValueField class="col-span-3" form="edit-profile" name="username" label="Username" errors={errors.username ?? []} required minlength={3} maxlength={20} value={page.data.user.username} />
								<ValueField class="col-span-3" form="edit-profile" name="name" label="Name" errors={errors.name ?? []} value={page.data.user.name ?? ''} />
							</div>
							<FormErrors id="edit-profile-form-error" errors={errors.form ?? []} />
							<div class="mt-8 flex justify-center">
								<StatusButton size="wide" name="intent" value="update-profile" status={status} label="Save changes" />
							</div>
						</form>
						<div class="border-foreground col-span-6 my-6 h-1 border-b-[1.5px]"></div>
						<div class="col-span-full flex flex-col gap-6">
							<div>
								<a href="/settings/profile/change-email">
									<span class="inline-flex items-center gap-1.5">
										<svg class="size-[1em] inline self-center">
											<use href={`${sprite}#envelope-closed`} />
										</svg>
										Change email from {page.data.user.email}
									</span>
								</a>
							</div>
							<div>
								<a href="/settings/profile/two-factor">
									@if (page.data.isTwoFactorEnabled) {
										<span class="inline-flex items-center gap-1.5">
											<svg class="size-[1em] inline self-center">
												<use href={`${sprite}#lock-closed`} />
											</svg>
											2FA is enabled
										</span>
									} @else {
										<span class="inline-flex items-center gap-1.5">
											<svg class="size-[1em] inline self-center">
												<use href={`${sprite}#lock-open-1`} />
											</svg>
											Enable 2FA
										</span>
									}
								</a>
							</div>
							<div>
								<a href={page.data.hasPassword ? '/settings/profile/password' : '/settings/profile/password/create'}>
									<span class="inline-flex items-center gap-1.5">
										<svg class="size-[1em] inline self-center">
											<use href={`${sprite}#dots-horizontal`} />
										</svg>
										{page.data.hasPassword ? 'Change Password' : 'Create a Password'}
									</span>
								</a>
							</div>
							<div>
								<a href="/settings/profile/connections">
									<span class="inline-flex items-center gap-1.5">
										<svg class="size-[1em] inline self-center">
											<use href={`${sprite}#link-2`} />
										</svg>
										Manage connections
									</span>
								</a>
							</div>
							<div>
								<a href="/settings/profile/passkeys">
									<span class="inline-flex items-center gap-1.5">
										<svg class="size-[1em] inline self-center">
											<use href={`${sprite}#passkey`} />
										</svg>
										Manage passkeys
									</span>
								</a>
							</div>
							<div>
								<a download="my-epic-notes-data.json" href="/resources/download-user-data">
									<span class="inline-flex items-center gap-1.5">
										<svg class="size-[1em] inline self-center">
											<use href={`${sprite}#download`} />
										</svg>
										Download your data
									</span>
								</a>
							</div>
							<div>
								@if (page.data.user._count.sessions - 1 > 0) {
									<form
										action="/settings/profile?index"
										method="post"
										onSubmit={async (event) => {
											event.preventDefault();
											const calledOff = spinLater(() => (signOutStatus = 'pending'));
											await send(event.target as HTMLFormElement, event.submitter, { fetcher: true }).finally(calledOff);
											signOutStatus = 'success';
										}}
									>
										<button
											data-slot="button"
											class={buttonClass(signOutCheck ? 'destructive' : 'default', undefined, 'flex justify-center gap-4')}
											type="submit"
											name="intent"
											value="sign-out-of-sessions"
											onBlur={() => (signOutCheck = false)}
											onKeyUp={(event) => {
												if (event.key === 'Escape') signOutCheck = false;
											}}
											onClick={(event) => {
												if (!signOutCheck) {
													event.preventDefault();
													signOutCheck = true;
												}
											}}
										>
											<div>
												<span class="inline-flex items-center gap-1.5">
													<svg class="size-[1em] inline self-center">
														<use href={`${sprite}#avatar`} />
													</svg>
													{signOutCheck ? 'Are you sure?' : `Sign out of ${page.data.user._count.sessions - 1} other sessions`}
												</span>
											</div>
											@if (signOutStatus === 'pending') {
												<div role="status" class="inline-flex size-6 items-center justify-center">
													<svg class="size-[1em] inline self-center animate-spin">
														<title>loading</title>
														<use href={`${sprite}#update`} />
													</svg>
												</div>
											} @else if (signOutStatus === 'success') {
												<div role="status" class="inline-flex size-6 items-center justify-center">
													<svg class="size-[1em] inline self-center">
														<title>success</title>
														<use href={`${sprite}#check`} />
													</svg>
												</div>
											}
										</button>
									</form>
								} @else {
									<span class="inline-flex items-center gap-1.5">
										<svg class="size-[1em] inline self-center">
											<use href={`${sprite}#avatar`} />
										</svg>
										This is your only session
									</span>
								}
							</div>
							<div>
								<form
									action="/settings/profile?index"
									method="post"
									onSubmit={async (event) => {
										event.preventDefault();
										const calledOff = spinLater(() => (deleteStatus = 'pending'));
										try {
											await send(event.target as HTMLFormElement, event.submitter, { fetcher: true });
										} finally {
											calledOff();
											deleteStatus = 'idle';
										}
									}}
								>
									<button
										data-slot="button"
										class={buttonClass(deleteCheck ? 'destructive' : 'default', undefined, cn('flex justify-center gap-4'))}
										type="submit"
										name="intent"
										value="delete-data"
										onBlur={() => (deleteCheck = false)}
										onKeyUp={(event) => {
											if (event.key === 'Escape') deleteCheck = false;
										}}
										onClick={(event) => {
											if (!deleteCheck) {
												event.preventDefault();
												deleteCheck = true;
											}
										}}
									>
										<div>
											<span class="inline-flex items-center gap-1.5">
												<svg class="size-[1em] inline self-center">
													<use href={`${sprite}#trash`} />
												</svg>
												{deleteCheck ? 'Are you sure?' : 'Delete all your data'}
											</span>
										</div>
									</button>
								</form>
							</div>
						</div>
					</div>
				</SettingsLayout>
			} @else {
				<div class="text-h2 container flex items-center justify-center p-20">
					<p>{page.status} {page.error}</p>
				</div>
			}
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
