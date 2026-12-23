// The parts around every list: search, table or cards, sorting, pages.
import { state } from '@markless/core';
import { lucide } from '@markless/ui';
import { go, searchFor, sortBy } from '../lib/address.ts';
import { onSettled } from '../lib/behaviors.ts';
import { t } from '../lib/i18n.ts';
import { toggleCards } from '../lib/cards.ts';
import { button, fieldBox, fieldInput } from '../lib/ui.ts';
import type { PagerView } from '../server/lists.ts';

const SEARCH = `${fieldInput} [&::-webkit-search-cancel-button]:hidden`;

/** A press on the glass is a press on the field. Called from a handler: named as one itself it is left out of the page (umami-LOG.md, 68). */
const toField = (event: MouseEvent) => (event.target as HTMLElement).closest('[role=search]')?.querySelector('input')?.focus();

export function SearchField({ value, autofocus = false }: { value: string; autofocus?: boolean }) @{
	// What is typed stays while answers to its first letters come in
	let typed = state<string | null>(null);
	const search = (next: string) => {
		typed = next;
		searchFor(next);
	};
	<div class="w-full max-w-md" attach={onSettled(value)} onSettled={() => (typed = null)}>
		<div role="search" data-slot="input-group" class={fieldBox}>
			<div class="flex h-auto shrink-0 cursor-text select-none items-center justify-center gap-2 text-sm font-medium text-fg-muted order-first ps-3 py-0" onClick={(event: MouseEvent) => toField(event)}><lucide.search class="w-4 h-4 text-fg-muted" /></div>
			<input type="search" value={typed ?? value} placeholder={t('label.search')} aria-label={t('label.search')} autofocus={autofocus} class={SEARCH} onInput={(event: InputEvent) => search((event.currentTarget as HTMLInputElement).value)} />
			<div class="order-last pe-2 flex items-center" hidden={!(typed ?? value)}>
				<button type="button" aria-label="Clear" class={button('quiet', 'icon-xs')} onClick={() => search('')}><lucide.x class="w-4 h-4" /></button>
			</div>
		</div>
	</div>
}

/** A search field a component answers itself. */
export function SearchInput({ value, placeholder = '', onInput }: { value: string; placeholder?: string; onInput: (text: string) => void }) @{
	<div role="search" class={fieldBox}>
		<div class="flex h-auto shrink-0 cursor-text select-none items-center justify-center gap-2 text-sm font-medium text-fg-muted order-first ps-3 py-0" onClick={(event: MouseEvent) => toField(event)}><lucide.search class="w-4 h-4 text-fg-muted" /></div>
		<input type="search" value={value} placeholder={placeholder} aria-label={t('label.search')} class={SEARCH} onInput={(event: InputEvent) => onInput((event.currentTarget as HTMLInputElement).value)} />
		<div class="order-last pe-2 flex items-center" hidden={!value}><button type="button" aria-label="Clear" class={button('quiet', 'icon-xs')} onClick={() => onInput('')}><lucide.x class="w-4 h-4" /></button></div>
	</div>
}

export function CardsButton() @{
	<div class="cards-button flex flex-row items-center gap-[var(--zen-gap)]">
		<button type="button" class={button('zero')} aria-label={t('label.switch-to-card-view')} onClick={(event: MouseEvent) => toggleCards(event.currentTarget as HTMLElement)}>
			<span class="to-cards" data-hint={t('label.switch-to-card-view')}><lucide.layoutgrid class="w-4 h-4" /></span>
			<span class="to-table" data-hint={t('label.switch-to-table-view')}><lucide.table2 class="w-4 h-4" /></span>
		</button>
	</div>
}

const ARROW = 'transform:scale(0.9);transform-origin:center;opacity:';

export function SortLabel({ label, name, first = 'asc', sorted = '' }: { label: string; name: string; first?: 'asc' | 'desc'; sorted?: string }) @{
	<button type="button" class="inline-flex appearance-none items-center gap-1 border-0 bg-transparent p-0 text-inherit cursor-pointer" aria-pressed={sorted ? 'true' : 'false'} onClick={() => sortBy(name, first)}>
		<span>{label}</span>
		<span aria-hidden="true" style="display:inline-flex;flex-direction:column;gap:0px;line-height:0;color:var(--zen-fg-muted);opacity:0.8">
			<span style={`${ARROW}${sorted === 'asc' ? '1;color:var(--zen-fg)' : '0.55'}`}><lucide.chevronup class="w-4 h-4" /></span>
			<span style={`margin-top:-6px;${ARROW}${sorted === 'desc' ? '1;color:var(--zen-fg)' : '0.55'}`}><lucide.chevrondown class="w-4 h-4" /></span>
		</span>
	</button>
}

export function Pager({ pager }: { pager: PagerView }) @{
	<div class="mt-4 flex flex-row" hidden={!pager.records}>
		<div class="flex flex-row flex-wrap justify-between items-center gap-3" style="flex-grow:1">
			<span class="text-sm text-fg-muted">{pager.records}</span>
			<div class="flex flex-row flex-nowrap justify-end items-center gap-3" style="white-space:nowrap" hidden={!pager.pages}>
				<span class="text-sm text-fg-muted">{pager.pages}</span>
				<div class="flex flex-row gap-1">
					<button type="button" class={button('outline')} aria-label="Previous page" disabled={pager.first} onClick={() => go({ page: pager.page - 1 })}><lucide.chevronleft class="w-4 h-4" /></button>
					<button type="button" class={button('outline')} aria-label="Next page" disabled={pager.last} onClick={() => go({ page: pager.page + 1 })}><lucide.chevronright class="w-4 h-4" /></button>
				</div>
			</div>
		</div>
	</div>
}
