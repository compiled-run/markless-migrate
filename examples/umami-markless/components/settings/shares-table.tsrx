// What every list of share links is made of: its rows, and how a shared page may look.
import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import { t } from '../../lib/i18n.ts';
import type { Share } from '../../lib/share-sections.ts';
import { button, label } from '../../lib/ui.ts';
import { Switch } from '../form-fields.tsrx';

export function SharesTable({ shares, onEdit, onRemove }: { shares: readonly Share[]; onEdit: (share: Share) => void; onRemove: (share: Share) => void }) @{
	let copied = state('');
	// Named: a prop read in a handler that also calls a callback is undefined when the parent only hands it on (umami-LOG.md, 72)
	const all = computed(() => shares);
	const rows = computed(() => shares.map((share) => ({ ...share, copied: share.id === copied })));
	<div class="shares text-sm" hidden={shares.length === 0} onClick={async (event: MouseEvent) => {
		const pressed = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
		const share = all.find((one) => one.id === pressed?.dataset.row);
		if (!pressed || !share) return;
		if (pressed.dataset.action === 'edit') onEdit(share);
		else if (pressed.dataset.action === 'delete') onRemove(share);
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
}

export function ShareLook({ canFilter, theme, onChange }: { canFilter: boolean; theme: string; onChange: (next: { canFilter?: boolean; theme?: string }) => void }) @{
	<>
		<div class="flex flex-col gap-2"><span class={label}>{t('label.filters')}</span><Switch on={canFilter} label={t('label.filters-enabled')} onChange={(next) => onChange({ canFilter: next })} /></div>
		<div class="flex flex-col gap-2">
			<span class={label}>{t('label.theme')}</span>
			<div class="flex flex-row gap-[var(--zen-gap)]" onClick={(event: MouseEvent) => {
				const chosen = (event.target as HTMLElement).closest<HTMLElement>('[data-theme-id]')?.dataset.themeId;
				if (chosen) onChange({ theme: chosen });
			}}>
				<button type="button" class={button(theme === 'light' ? 'primary' : 'default')} aria-label="Light" data-theme-id="light"><lucide.sun class="w-4 h-4" /></button>
				<button type="button" class={button(theme === 'system' ? 'primary' : 'default')} aria-label="System" data-theme-id="system"><lucide.monitor class="w-4 h-4" /></button>
				<button type="button" class={button(theme === 'dark' ? 'primary' : 'default')} aria-label="Dark" data-theme-id="dark"><lucide.moon class="w-4 h-4" /></button>
			</div>
		</div>
	</>
}
