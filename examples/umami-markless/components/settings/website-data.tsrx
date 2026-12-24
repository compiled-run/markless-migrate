import { state } from '@markless/core';
import { navigate } from '@markless/router';
import type { WebsiteSettingsView } from '../../server/pages/website-settings.ts';
import { api, errorText } from '../../lib/api.ts';
import { cleanWhen } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { button } from '../../lib/ui.ts';
import { ActionRow } from '../action-row.tsrx';
import { Confirm } from '../confirm.tsrx';
import { Dialog } from '../dialog.tsrx';
import { FormError, SubmitButton } from '../fields.tsrx';
import { SelectField } from '../form-fields.tsrx';

/** What cannot be taken back: a site given away, emptied or deleted. A file of its own: beside the page's other parts in
 * one file its dialogs never hear that they are to open (umami-LOG.md, 73). */
export function WebsiteData({ site }: { site: WebsiteSettingsView }) @{
	let moving = state(false);
	let resetting = state(false);
	let deleting = state(false);
	let team = state('');
	let failed = state('');
	let busy = state(false);
	const move = async () => {
		await api.post(`/websites/${site.id}/transfer`, site.isTeamSite ? { userId: site.me } : { teamId: team });
		void navigate(site.list as never);
	};
	<div class="flex flex-col gap-6">
		<div hidden={site.isAdminPage}><ActionRow label={t('label.transfer-website')} text={t('message.transfer-website')}><button type="button" class={button()} disabled={!site.canTransfer} onClick={() => (moving = true)}>{t('label.transfer')}</button></ActionRow></div>
		<ActionRow label={t('label.reset-website')} text={t('message.reset-website-warning')}><button type="button" class={button()} onClick={() => (resetting = true)}>{t('label.reset')}</button></ActionRow>
		<ActionRow label={t('label.delete-website')} text={t('message.delete-website-warning')}><button type="button" class={button('danger')} data-test="button-delete" onClick={() => (deleting = true)}>{t('label.delete')}</button></ActionRow>
		@if (site.isTeamSite) {
			<Confirm small title={t('label.transfer-website')} label={t('label.transfer')} danger={false} open={moving} message={t('message.transfer-team-website-to-user')} onConfirm={move} onClose={() => (moving = false)} />
		} @else {
			<Dialog small title={t('label.transfer-website')} open={moving} onChange={(next) => (moving = next)}>
				<form class="flex flex-col relative text-sm gap-3" attach={cleanWhen(moving)} onReset={() => (team = '')} onSubmit={async (event: SubmitEvent) => {
					event.preventDefault();
					failed = '';
					busy = true;
					try {
						await move();
						moving = false;
					} catch (error) {
						failed = errorText(error);
					} finally {
						busy = false;
					}
				}}>
					<FormError text={failed} />
					<span>{t('message.transfer-user-website-to-team')}</span>
					<SelectField name="teamId" label="" options={site.teams} onPick={(next) => (team = next)} />
					<div class="pt-3 flex flex-row justify-end gap-3">
						<button type="button" class={button()} onClick={() => (moving = false)}>{t('label.cancel')}</button>
						<SubmitButton text={t('label.transfer')} busy={busy} disabled={!team} />
					</div>
				</form>
			</Dialog>
		}
		<Confirm small title={t('label.reset-website')} label={t('label.reset')} danger={false} typed="RESET" open={resetting} message={t('message.action-confirmation', { confirmation: 'RESET' })} onConfirm={() => api.post(`/websites/${site.id}/reset`)} onClose={() => (resetting = false)} />
		<Confirm small title={t('label.delete-website')} label={t('label.delete')} typed="DELETE" open={deleting} message={t('message.action-confirmation', { confirmation: 'DELETE' })} onConfirm={async () => {
			await api.remove(`/websites/${site.id}`);
			void navigate(site.list as never);
		}} onClose={() => (deleting = false)} />
	</div>
}
