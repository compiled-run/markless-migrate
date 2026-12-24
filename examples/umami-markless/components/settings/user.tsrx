import { state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { UserView } from '../../server/pages/admin.ts';
import { api, errorText } from '../../lib/api.ts';
import { check, formValues, passwordRule } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { toast } from '../../lib/toasts.ts';
import { button, card, tab } from '../../lib/ui.ts';
import type { WebsitesView } from '../../server/pages/websites.ts';
import { Confirm } from '../confirm.tsrx';
import { Pager } from '../data-grid.tsrx';
import { FormError, PasswordField, SubmitButton, TextField } from '../fields.tsrx';
import { SelectField, Switch } from '../form-fields.tsrx';
import { WebsitesTable } from '../websites/websites-table.tsrx';

const TABS = ['details', 'websites', 'security'];

/** One user, for an administrator. */
export function User({ user, sites }: { user: UserView; sites: WebsitesView }) @{
	let shown = state('details');
	let resetting = state(false);
	let error = state('');
	let failed = state('');
	let busy = state(false);
	<div class="flex flex-col gap-6">
		<div class="border-b border-edge py-6 mb-6 flex flex-row items-center gap-3"><lucide.user class="w-5 h-5 text-fg-muted" /><h2 class="font-semibold tracking-tight text-lg md:text-2xl lg:text-3xl">{user.username}</h2></div>
		<div class={card}>
			<div role="tablist" class="flex flex-row gap-6 border-b border-edge" onClick={(event: MouseEvent) => (shown = (event.target as HTMLElement).closest<HTMLElement>('[role=tab]')?.dataset.id ?? shown)}>
				@for (const one of TABS.map((id) => ({ id, on: id === shown })); key one.id) {
					<button type="button" role="tab" class={tab} data-id={one.id} aria-selected={one.on ? 'true' : 'false'}>{t(`label.${one.id}`)}</button>
				}
			</div>
			<form class="flex flex-col relative text-sm gap-3" style="max-width:500px" novalidate hidden={shown !== 'details'} onSubmit={async (event: SubmitEvent) => {
				event.preventDefault();
				const { username, password, role } = formValues(event);
				error = check({ password: password ?? '' }, { password: passwordRule(false) })?.password ?? '';
				if (error) return;
				failed = '';
				busy = true;
				try {
					await api.post(`/users/${user.id}`, { username, ...(password && { password }), ...(role && { role }) });
					toast(t('message.saved'));
				} catch (reason) {
					failed = errorText(reason);
				} finally {
					busy = false;
				}
			}}>
				<FormError text={failed} />
				<TextField name="username" label={t('label.username')} test="input-username" value={user.username} />
				<PasswordField name="password" label={t('label.password')} inputTest="input-password" autocomplete="new-password" error={error} />
				@if (!user.isMe) {
					<SelectField name="role" label={t('label.role')} value={user.role} options={[{ value: 'view-only', label: t('label.view-only') }, { value: 'user', label: t('label.user') }, { value: 'admin', label: t('label.admin') }]} />
				}
				<div class="pt-3 flex flex-row justify-end gap-3"><SubmitButton text={t('label.save')} busy={busy} test="button-submit" /></div>
			</form>
			<div class="flex flex-col gap-4" style="min-height:300px" data-grid data-cards={sites.cards ? '' : undefined} hidden={shown !== 'websites'}>
				<div hidden={!!sites.empty}><WebsitesTable rows={sites.rows} sorted={sites.sorted} canEdit={true} /></div>
				<div class="text-fg-muted flex flex-row justify-center items-center" style="min-height:70px" hidden={!sites.empty}>{sites.empty}</div>
				<Pager pager={sites.pager} />
			</div>
			<div class="flex flex-col gap-6" style="max-width:500px" hidden={shown !== 'security'}>
				<div class="flex flex-row items-center gap-3"><span class="font-bold">{t('label.two-factor-auth')}</span><span class="badge" data-look={user.twoFactor.enabled ? 'good' : ''}>{t(user.twoFactor.enabled ? 'label.two-factor-active' : 'label.two-factor-status-not-configured')}</span></div>
				<span class="text-sm text-fg-muted">{t('message.two-factor-require-user-description')}</span>
				<span class="text-sm text-fg-muted" hidden={user.twoFactor.configured}>{t('message.two-factor-error-not-configured')}</span>
				<Switch on={user.twoFactor.global || user.twoFactor.required} label={t('label.two-factor-require-user')} disabled={user.twoFactor.global || (!user.twoFactor.configured && !user.twoFactor.required)} title={user.twoFactor.global ? t('label.two-factor-global-active-tooltip') : undefined} onChange={(next) => api.post(`/admin/users/${user.id}/2fa`, { required: next })} />
				<div class="flex flex-col gap-3" hidden={!user.twoFactor.enabled}>
					<span class="font-bold">{t('label.two-factor-reset')}</span>
					<span class="text-sm text-fg-muted">{t('message.two-factor-reset-description')}</span>
					<div class="flex flex-row"><button type="button" class={button('danger', 'sm')} onClick={() => (resetting = true)}>{t('label.reset')}</button></div>
				</div>
			</div>
		</div>
		<Confirm small title={t('label.two-factor-reset')} label={t('label.reset')} typed="RESET" open={resetting} message={t('message.action-confirmation', { confirmation: 'RESET' })} onConfirm={() => api.remove(`/admin/users/${user.id}/2fa`)} onClose={() => (resetting = false)} />
	</div>
}
