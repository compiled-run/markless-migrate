import { element, state } from '@markless/core';
import { lucide, popover } from '@markless/ui';
import { choicesOf, type Kind, type Named } from '../lib/choices.ts';
import { t } from '../lib/i18n.ts';
import { stepOptions } from '../lib/options.ts';
import { option, popup, selectTrigger } from '../lib/ui.ts';

/** The kit's Select with a search field: one of a long list. */
export function SearchSelect({ kind, value, text, name, onChange }: { kind: Kind; value: string; text: string; name: string; onChange: (value: string) => void }) @{
	let open = state(false);
	let words = state('');
	let shown = state<readonly Named[]>([]);
	const field = element<HTMLInputElement>();
	const list = element<HTMLDivElement>();
	<popover.root open={open} onChange={(next: boolean) => {
		open = next;
		if (!next) return;
		shown = choicesOf(kind);
		words = '';
		requestAnimationFrame(() => {
			field?.focus({ preventScroll: true });
			list?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
		});
	}}>
		<popover.trigger class={selectTrigger} style="width:250px" role="combobox" aria-label={name}>
			<span class="truncate">{text}</span>
			<lucide.chevrondown class="w-4 h-4 text-fg-muted" />
		</popover.trigger>
		<popover.content class={popup} style="min-width:250px;padding:0;overflow:hidden" aria-label={name} onKeydown={(event: KeyboardEvent) => stepOptions(event)}>
			<div class="relative flex items-center border-b border-edge">
				<lucide.search class="w-4 h-4 text-fg-muted ms-3" />
				<input el={field} type="search" value={words} class="h-9 w-full px-3 py-1 text-sm bg-transparent outline-none" placeholder={t('label.search')} aria-label={t('label.search')} onInput={(event: InputEvent) => {
					words = (event.currentTarget as HTMLInputElement).value;
					shown = choicesOf(kind, words);
				}} />
			</div>
			<div el={list} role="listbox" class="p-1 overflow-y-auto" style="max-height:440px" onClick={(event: MouseEvent) => {
				const id = (event.target as HTMLElement).closest<HTMLElement>('[role=option]')?.dataset.id;
				if (!id) return;
				open = false;
				if (id !== value) onChange(id);
			}}>
				@for (const one of shown.map((each) => ({ ...each, on: each.id === value })); key one.id) {
					<div role="option" tabindex="-1" class={option} data-id={one.id} aria-selected={one.on ? 'true' : 'false'}>{one.label}<span class="mark-on"><lucide.check class="w-4 h-4" /></span></div>
				}
				<div class="px-2 py-8 text-center text-sm text-fg-muted" hidden={shown.length > 0}>{t('message.no-results-found')}</div>
			</div>
		</popover.content>
	</popover.root>
}
