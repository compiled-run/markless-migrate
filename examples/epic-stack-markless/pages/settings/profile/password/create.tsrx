import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Field, FormErrors, StatusButton } from '../../../../components/forms.tsrx';
import { Layout } from '../../../../components/layout.tsrx';
import { SettingsLayout } from '../../../../components/settings-layout.tsrx';
import { answer } from '../../../../lib/answer.ts';
import { revalidate, submitForm, type FieldErrors } from '../../../../lib/forms.ts';
import { onAgain } from '../../../../lib/again.ts';
import { load } from '../../../../lib/load.ts';
import { CreatePasswordSchema } from '../../../../lib/schemas.ts';
import { buttonClass } from '../../../../lib/ui.ts';

/** The original's app/routes/settings/profile/password_.create.tsx. */
export default function CreatePassword({ url, http }: PageProps) @{
	let reloads = state(0);
	const page = computed(async () => {
		reloads;
		return load('createPassword', url);
	});
	if (page.status !== 200 || page.cookies.length) answer(http, page);
	let errors = state<FieldErrors>({});
	let status = state<'idle' | 'sending' | 'pending' | 'error'>('idle');

	@try {
		<Layout root={page.root}>
			<SettingsLayout username={page.root.user?.username ?? ''} crumb="Password" crumbIcon="dots-horizontal" crumbPath="/settings/profile/password/create">
				<form
					id="password-create-form"
					attach={() => onAgain(() => reloads++)}
					novalidate
					class="mx-auto max-w-md"
					action="/settings/profile/password/create"
					method="post"
					onFocusOut={(event) => {
						const found = revalidate(event, CreatePasswordSchema, errors);
						if (found) errors = found;
					}}
					onSubmit={(event) =>
						submitForm(
							event,
							CreatePasswordSchema,
							(next) => {
								errors = next.errors;
								status = next.status;
							},
						)}
				>
					<Field form="password-create-form" name="password" label="New Password" type="password" errors={errors.password ?? []} required minlength={6} autocomplete="new-password" />
					<Field form="password-create-form" name="confirmPassword" label="Confirm New Password" type="password" errors={errors.confirmPassword ?? []} required minlength={6} autocomplete="new-password" />
					<FormErrors id="password-create-form-form-error" errors={errors.form ?? []} />
					<div class="grid w-full grid-cols-2 gap-6">
						<a data-slot="button" class={buttonClass('secondary', undefined)} href="/settings/profile">Cancel</a>
						<StatusButton status={status} label="Create Password" />
					</div>
				</form>
			</SettingsLayout>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
