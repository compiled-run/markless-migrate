import { computed, state } from '@markless/core';
import { api, errorText } from '../lib/api.ts';
import { check, cleanWhen, formValues, passwordRule, required, type Errors } from '../lib/form.ts';
import { t } from '../lib/i18n.ts';
import { toast } from '../lib/toasts.ts';
import { button } from '../lib/ui.ts';
import type { Choice } from './choice.tsrx';
import { Dialog } from './dialog.tsrx';
import { FormError, PasswordField, SubmitButton, TextField } from './fields.tsrx';
import { SelectField, UserField } from './form-fields.tsrx';

export type Field = { readonly name: string; readonly label: string; readonly kind?: 'text' | 'password' | 'select' | 'user'; readonly value?: string; readonly optional?: boolean; readonly options?: readonly Choice[]; readonly test?: string; readonly without?: string };

/**
 * A dialog with a form that saves to one address: some texts, a password, a user, a choice, in that order.
 * One list with an @switch over the kinds would do, but a page with such a list does not wake up (umami-LOG.md, finding 29).
 */
export function FormDialog({ open, title, width = '400px', small = true, fields, path, submit, submitTest, onClose, onSaved }: { submitTest?: string; width?: string; small?: boolean; open: boolean; title: string; fields: readonly Field[]; path: string; submit: string; onClose: () => void; onSaved?: (answer: any) => void }) @{
	let errors = state<Errors>({});
	let failed = state('');
	let busy = state(false);
	const rows = computed(() => fields.map((field) => ({ value: '', kind: 'text', options: [], without: '', ...field, error: Object.entries(errors).find(([name]) => name === field.name)?.[1] ?? '' })));
	const texts = computed(() => rows.filter((field) => field.kind === 'text'));
	const password = computed(() => rows.find((field) => field.kind === 'password') ?? null);
	const user = computed(() => rows.find((field) => field.kind === 'user') ?? null);
	const choice = computed(() => rows.find((field) => field.kind === 'select') ?? null);
	const close = () => {
		errors = {};
		failed = '';
		onClose();
	};
	<Dialog title={title} width={width} small={small} open={open} onChange={(next) => next || close()}>
		<form class="flex flex-col relative text-sm gap-3" novalidate attach={cleanWhen(open)} onSubmit={async (event: SubmitEvent) => {
			event.preventDefault();
			const values = formValues(event);
			const wrong = check(values, Object.fromEntries(rows.map(({ name, kind, optional }) => [name, kind === 'password' ? passwordRule(!optional) : (value: string) => !optional && required(value)])));
			errors = wrong ?? {};
			if (wrong) return;
			busy = true;
			failed = '';
			try {
				const answer = await api.post(path, values);
				toast(t('message.saved'));
				onSaved?.(answer);
				close();
			} catch (error) {
				failed = errorText(error);
			} finally {
				busy = false;
			}
		}}>
			<FormError text={failed} />
			@for (const field of texts; key field.name) {
				<TextField name={field.name} label={field.label} test={field.test} value={field.value} error={field.error} />
			}
			@if (password) {
				<PasswordField name={password.name} label={password.label} inputTest={password.test} error={password.error} autocomplete="new-password" />
			}
			@if (user) {
				<UserField name={user.name} label={user.label} without={user.without} error={user.error} />
			}
			@if (choice) {
				<SelectField name={choice.name} label={choice.label} value={choice.value} options={choice.options} error={choice.error} />
			}
			<div class="pt-3 flex flex-row justify-end gap-3">
				<button type="button" class={button()} disabled={busy} onClick={close}>{t('label.cancel')}</button>
				<SubmitButton text={submit} busy={busy} test={submitTest} />
			</div>
		</form>
	</Dialog>
}
