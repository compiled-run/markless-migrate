import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import { api, errorText } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { NEW_SHARE, SHARE_SECTIONS, shareParameters, type Share } from '../../lib/share-sections.ts';
import { button } from '../../lib/ui.ts';
import { Confirm } from '../confirm.tsrx';
import { Dialog } from '../dialog.tsrx';
import { FormError, SubmitButton } from '../fields.tsrx';
import { CopyField } from '../form-fields.tsrx';
import { ShareLook, SharesTable } from './shares-table.tsrx';
import { fieldBox, fieldInput, label } from '../../lib/ui.ts';

const COLUMNS = 'grid cols gap-3';

/** A site's share links: who has one sees the site without signing in. */
export function Shares({ websiteId, shares }: { websiteId: string; shares: readonly Share[] }) @{
	let open = state(false);
	let draft = state<Share>(NEW_SHARE);
	let removing = state({ id: '', slug: '' });
	let failed = state('');
	let busy = state(false);
	const sections = computed(() => SHARE_SECTIONS.map(({ id, items }) => ({ id, name: t(`label.${id}`), items: items.map((item) => ({ id: item, name: t(`label.${item}`), on: draft.shown.includes(item) })) })));
	const start = (share: Share) => {
		draft = share;
		failed = '';
		open = true;
	};
	<div class="flex flex-col gap-4">
		<div class="flex flex-row justify-between items-center">
			<h2 class="font-semibold tracking-tight text-2xl">{t('label.share')}</h2>
			<button type="button" class={button('primary')} onClick={() => start(NEW_SHARE)}><lucide.plus class="w-4 h-4" />{t('label.add')}</button>
		</div>
		<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={shares.length > 0}>{t('message.no-data-available')}</div>
		<span class="text-sm" hidden={shares.length === 0}>{t('message.share-url')}</span>
		<SharesTable shares={shares} onEdit={start} onRemove={({ id, slug }: Share) => (removing = { id, slug })} />
		<Dialog title={t('label.share')} width="600px" open={open} onChange={(next) => (open = next)}>
			<form class="flex flex-col relative text-sm gap-6" novalidate onSubmit={async (event: SubmitEvent) => {
				event.preventDefault();
				const { id, name, slug } = draft;
				busy = true;
				failed = '';
				try {
					await api.post(id ? `/share/id/${id}` : `/websites/${websiteId}/shares`, { name, ...(id && { slug }), parameters: shareParameters(draft) });
					open = false;
				} catch (error) {
					failed = errorText(error);
				} finally {
					busy = false;
				}
			}}>
				<FormError text={failed} />
				<div hidden={!draft.url}><CopyField name="share-url" label={t('label.share-url')} value={draft.url} /></div>
				<div class="flex flex-col gap-2">
					<label for="field-share-name" class={label}>{t('label.name')}</label>
					<div class={fieldBox}><input id="field-share-name" name="name" class={fieldInput} autocomplete="off" autofocus value={draft.name} onInput={(event: InputEvent) => (draft = { ...draft, name: (event.currentTarget as HTMLInputElement).value })} /></div>
				</div>
				<div class={COLUMNS} style="--cols:repeat(2, 1fr);--cols-lg:repeat(3, 1fr)">
					<ShareLook canFilter={draft.canFilter} theme={draft.theme} onChange={(next: { canFilter?: boolean; theme?: string }) => (draft = { ...draft, ...next })} />
				</div>
				<hr class="border-edge" />
				<div class={COLUMNS} style="--cols:repeat(2, 1fr);--cols-lg:repeat(3, 1fr)" onChange={(event: Event) => {
					const { value, checked } = event.target as HTMLInputElement;
					draft = { ...draft, shown: checked ? [...draft.shown, value] : draft.shown.filter((id) => id !== value) };
				}}>
					@for (const section of sections; key section.id) {
						<div class="flex flex-col gap-3">
							<span class="font-bold">{section.name}</span>
							<div class="flex flex-col gap-1">
								@for (const item of section.items; key item.id) {
									<label class="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" class="tick" name={item.id} value={item.id} checked={item.on} />{item.name}</label>
								}
							</div>
						</div>
					}
				</div>
				<div class="pt-3 flex flex-row justify-end gap-3">
					<button type="button" class={button()} disabled={busy} onClick={() => (open = false)}>{t('label.cancel')}</button>
					<SubmitButton text={t('label.save')} busy={busy} disabled={!draft.name || draft.shown.length === 0} />
				</div>
			</form>
		</Dialog>
		<Confirm small title={t('label.confirm')} label={t('label.delete')} open={removing.id !== ''} message={t('message.confirm-remove', { target: removing.slug })} onConfirm={() => api.remove(`/share/id/${removing.id}`)} onClose={() => (removing = { id: '', slug: removing.slug })} />
	</div>
}
