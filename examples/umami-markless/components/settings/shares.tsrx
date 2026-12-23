import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import { api, errorText } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { NEW_SHARE, SHARE_SECTIONS, shareParameters, type Share } from '../../lib/share-sections.ts';
import { button } from '../../lib/ui.ts';
import { Confirm } from '../confirm.tsrx';
import { Dialog } from '../dialog.tsrx';
import { FormError, SubmitButton } from '../fields.tsrx';
import { CopyField, Switch } from '../form-fields.tsrx';
import { fieldBox, fieldInput, label } from '../../lib/ui.ts';

const COLUMNS = 'grid cols gap-3';

/** A site's share links: who has one sees the site without signing in. */
export function Shares({ websiteId, shares }: { websiteId: string; shares: readonly Share[] }) @{
	let open = state(false);
	let draft = state<Share>(NEW_SHARE);
	let removing = state({ id: '', slug: '' });
	let copied = state('');
	let failed = state('');
	let busy = state(false);
	const rows = computed(() => shares.map((share) => ({ ...share, copied: share.id === copied })));
	const sections = computed(() => SHARE_SECTIONS.map(({ id, items }) => ({ id, name: t(`label.${id}`), items: items.map((item) => ({ id: item, name: t(`label.${item}`), on: draft.shown.includes(item) })) })));
	const start = (share: Share) => {
		draft = share;
		failed = '';
		open = true;
	};
	<div class="flex flex-col gap-4">
		<div class="flex flex-row justify-between items-center">
			<h2 class="font-semibold tracking-tight text-base">{t('label.share')}</h2>
			<button type="button" class={button('primary')} onClick={() => start(NEW_SHARE)}><lucide.plus class="w-4 h-4" />{t('label.add')}</button>
		</div>
		<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={shares.length > 0}>{t('message.no-data-available')}</div>
		<span hidden={shares.length === 0}>{t('message.share-url')}</span>
		<div class="shares" hidden={shares.length === 0} onClick={async (event: MouseEvent) => {
			const pressed = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
			const share = shares.find((one) => one.id === pressed?.dataset.row);
			if (!pressed || !share) return;
			if (pressed.dataset.action === 'edit') start(share);
			else if (pressed.dataset.action === 'delete') removing = { id: share.id, slug: share.slug };
			else {
				await navigator.clipboard.writeText(share.url);
				copied = share.id;
				setTimeout(() => (copied = ''), 2000);
			}
		}}>
			<div class="share-row share-top"><span class="font-bold">{t('label.name')}</span><span class="font-bold">{t('label.share-url')}</span><div></div></div>
			@for (const share of rows; key share.id) {
				<div class="share-row">
					<span class="share-name">{share.name}</span>
					<div class="share-link flex flex-row items-center min-w-0">
						<span class="truncate" style="min-width:0;flex:1" title={share.url}><a href={share.url} target="_blank" rel="noreferrer" class="underline decoration-edge underline-offset-4 hover:text-foreground-primary hover:decoration-primary">{share.url}</a></span>
						<a class={button('quiet')} href={share.url} target="_blank" rel="noreferrer" aria-label="Open URL"><lucide.externallink class="w-4 h-4" /></a>
						<button type="button" class={button('quiet')} aria-label="Copy URL" data-action="copy" data-row={share.id}><span class="inline-flex" hidden={share.copied}><lucide.copy class="w-4 h-4" /></span><span class="inline-flex" hidden={!share.copied}><lucide.check class="w-4 h-4" /></span></button>
					</div>
					<div class="share-do flex flex-row justify-end">
						<button type="button" class={button('quiet')} aria-label={t('label.edit')} data-action="edit" data-row={share.id}><lucide.squarepen class="w-4 h-4" /></button>
						<button type="button" class={button('quiet')} aria-label={t('label.delete')} data-action="delete" data-row={share.id}><lucide.trash class="w-4 h-4" /></button>
					</div>
				</div>
			}
		</div>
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
					<div class="flex flex-col gap-2"><span class={label}>{t('label.filters')}</span><Switch on={draft.canFilter} label={t('label.filters-enabled')} onChange={(next) => (draft = { ...draft, canFilter: next })} /></div>
					<div class="flex flex-col gap-2">
						<span class={label}>{t('label.theme')}</span>
						<div class="flex flex-row gap-[var(--zen-gap)]" onClick={(event: MouseEvent) => {
							const theme = (event.target as HTMLElement).closest<HTMLElement>('[data-theme-id]')?.dataset.themeId;
							if (theme) draft = { ...draft, theme };
						}}>
							<button type="button" class={button(draft.theme === 'light' ? 'primary' : 'default')} aria-label="Light" data-theme-id="light"><lucide.sun class="w-4 h-4" /></button>
							<button type="button" class={button(draft.theme === 'system' ? 'primary' : 'default')} aria-label="System" data-theme-id="system"><lucide.monitor class="w-4 h-4" /></button>
							<button type="button" class={button(draft.theme === 'dark' ? 'primary' : 'default')} aria-label="Dark" data-theme-id="dark"><lucide.moon class="w-4 h-4" /></button>
						</div>
					</div>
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
		<Confirm title={t('label.confirm')} label={t('label.delete')} open={removing.id !== ''} message={t('message.confirm-remove', { target: removing.slug })} onConfirm={() => api.remove(`/share/id/${removing.id}`)} onClose={() => (removing = { id: '', slug: removing.slug })} />
	</div>
}
