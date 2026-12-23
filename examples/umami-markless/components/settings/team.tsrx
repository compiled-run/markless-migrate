import { computed, state } from '@markless/core';
import { navigate } from '@markless/router';
import { lucide } from '@markless/ui';
import type { TeamView } from '../../server/pages/settings.ts';
import { api, errorText } from '../../lib/api.ts';
import { check, formValues, required } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { newTeamCode } from '../../lib/team-code.ts';
import { toast } from '../../lib/toasts.ts';
import { button, card } from '../../lib/ui.ts';
import { ActionRow } from '../action-row.tsrx';
import { Confirm } from '../confirm.tsrx';
import { FormError, SubmitButton, TextField } from '../fields.tsrx';
import { FormDialog } from '../form-dialog.tsrx';
import { CopyField, Switch } from '../form-fields.tsrx';
import { Grid } from '../grid.tsrx';

const NOBODY = { id: '', name: '', role: '' };

/** One team, for its members and, with more to do, for an administrator. */
export function Team({ team }: { team: TeamView }) @{
	let adding = state(false);
	let leaving = state(false);
	let deleting = state(false);
	let editing = state(NOBODY);
	let removing = state(NOBODY);
	const roles = [{ value: 'team-manager', label: t('label.manager') }, { value: 'team-member', label: t('label.member') }, { value: 'team-view-only', label: t('label.view-only') }];
	const roleField = computed(() => [{ name: 'role', label: t('label.role'), kind: 'select' as const, value: editing.role, options: roles }]);
	<div class="flex flex-col gap-6">
		<div class="border-b border-edge py-6 mb-6 grid cols" style="--cols:1fr;--cols-md:1fr 1fr">
			<div class="flex flex-row items-center gap-3"><lucide.users class="w-5 h-5 text-fg-muted" /><h2 class="font-semibold tracking-tight text-lg md:text-2xl lg:text-3xl">{team.name}</h2></div>
			<div class="flex flex-row justify-end items-center">
				<button type="button" class={button()} hidden={!team.canLeave} onClick={() => (leaving = true)}><span class="flex flex-row items-center gap-2"><lucide.logout class="w-4 h-4" />{t('label.leave')}</span></button>
			</div>
		</div>
		<div class={card}><TeamForm team={team} /></div>
		<div class={card}>
			<div class="flex flex-row justify-between items-center">
				<h2 class="font-semibold tracking-tight text-base">{t('label.members')}</h2>
				<button type="button" class={button()} hidden={!team.isAdminPage} onClick={() => (adding = true)}><span class="flex flex-row items-center gap-2"><lucide.plus class="w-4 h-4" />{t('label.add-member')}</span></button>
			</div>
			<Grid grid={team.members} onAction={({ action, row: id }: { action: string; row: string }) => {
				const member = team.people.find((one) => one.id === id) ?? NOBODY;
				if (action === 'edit') editing = member;
				else removing = member;
			}} />
		</div>
		@if (team.isAdminPage) {
			<div class={card}>
				<div class="flex flex-col gap-4">
					<span class="font-bold">{t('label.two-factor-auth')}</span>
					<span class="text-sm text-fg-muted" hidden={team.twoFactor.configured}>{t('message.two-factor-error-not-configured')}</span>
					<Switch on={team.twoFactor.global || team.twoFactor.required} label={t('label.two-factor-require-team')} disabled={team.twoFactor.global || (!team.twoFactor.configured && !team.twoFactor.required)} title={team.twoFactor.global ? t('label.two-factor-global-active-tooltip') : undefined} onChange={(next) => api.post(`/admin/teams/${team.id}/2fa`, { required: next })} />
					<span class="text-sm text-fg-muted">{t('message.two-factor-require-team-description')}</span>
				</div>
			</div>
		}
		@if (team.isOwner) {
			<div class={card}><ActionRow label={t('label.delete-team')} text={t('message.delete-team-warning')}><button type="button" class={button('danger')} onClick={() => (deleting = true)}>{t('label.delete')}</button></ActionRow></div>
		}
		<FormDialog title={t('label.add-member')} open={adding} path={`/teams/${team.id}/users`} submit={t('label.save')} fields={[{ name: 'userId', label: t('label.username'), kind: 'user', without: team.memberIds }, { name: 'role', label: t('label.role'), kind: 'select', options: roles }]} onClose={() => (adding = false)} />
		<FormDialog small={false} title={t('label.edit-member')} open={editing.id !== ''} path={`/teams/${team.id}/users/${editing.id}`} submit={t('label.save')} fields={roleField} onClose={() => (editing = { ...editing, id: '' })} />
		<Confirm title={t('label.confirm')} label={t('label.remove')} open={removing.id !== ''} message={t('message.confirm-remove', { target: removing.name })} onConfirm={() => api.remove(`/teams/${team.id}/users/${removing.id}`)} onClose={() => (removing = { ...removing, id: '' })} />
		<Confirm small title={t('label.leave-team')} label={t('label.leave')} danger={false} open={leaving} message={t('message.confirm-leave', { target: team.name })} onConfirm={async () => {
			await api.remove(`/teams/${team.id}/users/${team.me}`);
			void navigate('/settings/teams');
		}} onClose={() => (leaving = false)} />
		<Confirm small title={t('label.delete-team')} label={t('label.delete')} typed="DELETE" open={deleting} message={t('message.action-confirmation', { confirmation: 'DELETE' })} onConfirm={async () => {
			await api.remove(`/teams/${team.id}`);
			void navigate('/settings/teams');
		}} onClose={() => (deleting = false)} />
	</div>
}

export function TeamForm({ team }: { team: TeamView }) @{
	let code = state('');
	let error = state('');
	let failed = state('');
	let busy = state(false);
	<form class="flex flex-col relative text-sm gap-3" novalidate onSubmit={async (event: SubmitEvent) => {
		event.preventDefault();
		const { name, accessCode } = formValues(event);
		error = check({ name: name ?? '' }, { name: required })?.name ?? '';
		if (error) return;
		busy = true;
		failed = '';
		try {
			await api.post(`/teams/${team.id}`, { name, accessCode });
			toast(t('message.saved'));
		} catch (reason) {
			failed = errorText(reason);
		} finally {
			busy = false;
		}
	}}>
		<FormError text={failed} />
		<CopyField name="id" label={t('label.team-id')} value={team.id} />
		<TextField name="name" label={t('label.name')} value={team.name} readonly={!team.canEdit} error={error} />
		<div class="flex flex-row items-end gap-[var(--zen-gap)]" hidden={!team.canEdit}>
			<CopyField name="accessCode" label={t('label.access-code')} value={code || team.accessCode} />
			<button type="button" class={button()} onClick={() => (code = newTeamCode())}><span class="flex flex-row items-center gap-2"><lucide.refreshcw class="w-4 h-4" />{t('label.regenerate')}</span></button>
		</div>
		<div class="pt-3 flex flex-row justify-end gap-3" hidden={!team.canEdit}><SubmitButton text={t('label.save')} busy={busy} /></div>
	</form>
}
