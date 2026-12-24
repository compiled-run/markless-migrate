import { state } from '@markless/core';
import { lucide } from '@markless/ui';
import { api, errorText } from '../../lib/api.ts';
import { focusWhen } from '../../lib/behaviors.ts';
import { required } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { NEW_SHARE, type Share } from '../../lib/share-sections.ts';
import { button } from '../../lib/ui.ts';
import { Confirm } from '../confirm.tsrx';
import { Dialog } from '../dialog.tsrx';
import { FormError, SubmitButton, TextField } from '../fields.tsrx';
import { CopyField } from '../form-fields.tsrx';
import { ShareLook, SharesTable } from './shares-table.tsrx';

/** The share links of a link, a pixel or a board: each shows the whole of it. A new one is written in the list's place. */
export function SimpleShares({ path, shares }: { path: string; shares: readonly Share[] }) @{
	let adding = state(false);
	let editing = state(false);
	let draft = state<Share>(NEW_SHARE);
	let removing = state({ id: '', slug: '' });
	let failed = state('');
	let wrong = state('');
	let busy = state(false);
	const start = (share: Share) => {
		draft = share;
		failed = '';
		wrong = '';
	};
	const change = (next: Partial<Share>) => (draft = { ...draft, ...next });
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const { id, slug, name, canFilter, theme } = draft;
		wrong = required(name) || '';
		if (wrong) return;
		busy = true;
		failed = '';
		try {
			await api.post(id ? `/share/id/${id}` : path, { name, ...(id && { slug }), parameters: { allowFilter: canFilter, ...(theme !== 'system' && { theme }) } });
			adding = false;
			editing = false;
		} catch (error) {
			failed = errorText(error);
		} finally {
			busy = false;
		}
	};
	<div class="flex flex-col gap-4">
		<div class="flex flex-row justify-between items-center">
			<h2 class="font-semibold tracking-tight text-2xl">{t('label.share')}</h2>
			<button type="button" class={button('primary')} hidden={adding} onClick={() => {
				start(NEW_SHARE);
				adding = true;
			}}><lucide.plus class="w-4 h-4" />{t('label.add')}</button>
		</div>
		<form class="flex flex-col relative text-sm gap-4" novalidate hidden={!adding} attach={focusWhen(adding)} onSubmit={save} onInput={(event: InputEvent) => {
			const { name, value } = event.target as HTMLInputElement;
			if (name === 'new-share') change({ name: value });
		}}>
			<FormError text={failed} />
			<TextField name="new-share" label={t('label.name')} value={adding ? draft.name : ''} error={wrong} autofocus />
			<div class="flex flex-row gap-6"><ShareLook canFilter={draft.canFilter} theme={draft.theme} onChange={change} /></div>
			<div class="flex flex-row justify-end gap-3">
				<button type="button" class={button()} disabled={busy} onClick={() => (adding = false)}>{t('label.cancel')}</button>
				<SubmitButton text={t('label.add')} busy={busy} />
			</div>
		</form>
		<span class="text-sm" hidden={shares.length === 0}>{t('message.share-url')}</span>
		<div hidden={adding}>
			<div hidden={shares.length === 0}><SharesTable shares={shares} onEdit={(share: Share) => {
				start(share);
				editing = true;
			}} onRemove={({ id, slug }: Share) => (removing = { id, slug })} /></div>
			<span class="text-fg-muted" hidden={shares.length > 0}>{t('message.no-data-available')}</span>
		</div>
		<Dialog title={t('label.share')} width="600px" open={editing} onChange={(next: boolean) => (editing = next)}>
			<form class="flex flex-col relative text-sm gap-6" novalidate onSubmit={save} onInput={(event: InputEvent) => {
				const { name, value } = event.target as HTMLInputElement;
				if (name === 'share') change({ name: value });
			}}>
				<FormError text={failed} />
				<CopyField name="share-url" label={t('label.share-url')} value={draft.url} />
				<TextField name="share" label={t('label.name')} value={draft.name} error={wrong} />
				<div class="flex flex-row gap-6"><ShareLook canFilter={draft.canFilter} theme={draft.theme} onChange={change} /></div>
				<div class="pt-3 flex flex-row justify-end gap-3">
					<button type="button" class={button()} disabled={busy} onClick={() => (editing = false)}>{t('label.cancel')}</button>
					<SubmitButton text={t('label.save')} busy={busy} />
				</div>
			</form>
		</Dialog>
		<Confirm title={t('label.confirm')} label={t('label.delete')} open={removing.id !== ''} message={t('message.confirm-remove', { target: removing.slug })} onConfirm={() => api.remove(`/share/id/${removing.id}`)} onClose={() => (removing = { id: '', slug: removing.slug })} />
	</div>
}
