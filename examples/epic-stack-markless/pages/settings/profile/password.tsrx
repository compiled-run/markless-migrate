import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Field, FormErrors, StatusButton } from '../../../components/forms.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { SettingsLayout } from '../../../components/settings-layout.tsrx';
import { answer } from '../../../lib/answer.ts';
import { revalidate, submitForm, type FieldErrors } from '../../../lib/forms.ts';
import { pageData } from '../../../server/page-data.ts';
import { passwordLoader } from '../../../server/pages/settings.ts';
import { ChangePasswordSchema } from '../../../lib/schemas.ts';
import { buttonClass } from '../../../lib/ui.ts';

/** The original's app/routes/settings/profile/password.tsx. */
export default function ChangePassword({ url, http }: PageProps) @{
	const page = computed(async () => pageData(passwordLoader, url));
	if (page.status !== 200 || page.cookies.length) answer(http.response, page);
	let errors = state<FieldErrors>({});
	let status = state<'idle' | 'pending' | 'error'>('idle');

	@try {
		<Layout root={page.root}>
			<SettingsLayout username={page.root.user?.username ?? ''} crumb="Password" crumbIcon="dots-horizontal" crumbPath="/settings/profile/password">
				<form
					id="password-change-form"
					novalidate
					class="mx-auto max-w-md"
					action="/settings/profile/password"
					method="post"
					onFocusOut={(event) => {
						const found = revalidate(event, ChangePasswordSchema, errors);
						if (found) errors = found;
					}}
					onSubmit={(event) =>
						submitForm(
							event,
							ChangePasswordSchema,
							(next) => {
								errors = next.errors;
								status = next.status;
							},
							['currentPassword', 'newPassword', 'confirmNewPassword'],
						)}
				>
					<Field form="password-change-form" name="currentPassword" label="Current Password" type="password" errors={errors.currentPassword ?? []} required minlength={6} autocomplete="current-password" />
					<Field form="password-change-form" name="newPassword" label="New Password" type="password" errors={errors.newPassword ?? []} required minlength={6} autocomplete="new-password" />
					<Field form="password-change-form" name="confirmNewPassword" label="Confirm New Password" type="password" errors={errors.confirmNewPassword ?? []} required minlength={6} autocomplete="new-password" />
					<FormErrors id="password-change-form-form-error" errors={errors.form ?? []} />
					<div class="grid w-full grid-cols-2 gap-6">
						<a data-slot="button" class={buttonClass('secondary', undefined)} href="/settings/profile">Cancel</a>
						<StatusButton status={status} label="Change Password" />
					</div>
				</form>
			</SettingsLayout>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
