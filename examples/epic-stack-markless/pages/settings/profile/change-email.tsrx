import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Field, FormErrors, StatusButton } from '../../../components/forms.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { SettingsLayout } from '../../../components/settings-layout.tsrx';
import { answer } from '../../../lib/answer.ts';
import { submitForm, type FieldErrors } from '../../../lib/forms.ts';
import { onAgain } from '../../../lib/again.ts';
import { load } from '../../../lib/load.ts';
import { ChangeEmailSchema } from '../../../lib/schemas.ts';

/** The original's app/routes/settings/profile/change-email.tsx. */
export default function ChangeEmail({ url, http }: PageProps) @{
	let reloads = state(0);
	const page = computed(async () => {
		reloads;
		return load('changeEmail', url);
	});
	if (page.status !== 200 || page.cookies.length) answer(http, page);
	let errors = state<FieldErrors>({});
	let status = state<'idle' | 'sending' | 'pending' | 'error'>('idle');

	@try {
		<Layout root={page.root}>
			<SettingsLayout username={page.root.user?.username ?? ''} crumb="Change Email" crumbIcon="envelope-closed" crumbPath="/settings/profile/change-email">
				<div attach={() => onAgain(() => reloads++)}>
					<h1 class="text-h1">Change Email</h1>
					<p>You will receive an email at the new email address to confirm.</p>
					<p>An email notice will also be sent to your old address {page.data?.user.email ?? ''}.</p>
					<div class="mx-auto mt-5 max-w-sm">
						<form
							id="change-email-form"
							novalidate
							action="/settings/profile/change-email"
							method="post"
							onSubmit={(event) =>
								submitForm(event, ChangeEmailSchema, (next) => {
									errors = next.errors;
									status = next.status;
								})}
						>
							<Field form="change-email-form" name="email" label="New Email" type="email" errors={errors.email ?? []} required minlength={3} maxlength={100} autocomplete="email" />
							<FormErrors id="change-email-form-form-error" errors={errors.form ?? []} />
							<div>
								<StatusButton status={status} label="Send Confirmation" />
							</div>
						</form>
					</div>
				</div>
			</SettingsLayout>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
