import type { Children } from '@markless/core';
import { computed, state } from '@markless/core';
import { navigate } from '@markless/router';
import { lucide } from '@markless/ui';
import type { FiltersView } from '../../server/filters.ts';
import type { ControlsView } from '../../server/pages/overview.ts';
import { chipsAt, onAddress } from '../../lib/chips.ts';
import { filterForm } from '../../lib/filter-form.tsrx';
import { t } from '../../lib/i18n.ts';
import { button } from '../../lib/ui.ts';
import { FilterButton } from '../filters/filter-button.tsrx';
import { Dialog } from '../dialog.tsrx';
import { SegmentForm } from '../segments/segment-form.tsrx';
import { DateFilter } from '../date-filter.tsrx';

const open = (query: string) => void navigate((location.pathname + (query ? `?${query}` : '')) as never);

/** What a page about a site is narrowed to: its filters and its range, or what a page puts in the range's place. */
export function Controls({ controls, search, compare, bounce, events, date = true, children }: { controls: ControlsView; search: string; compare?: boolean; bounce?: boolean; events?: boolean; date?: boolean; children?: Children }) @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<div class="grid gap-[var(--zen-gap)] cols" style="--cols:1fr;--cols-md:auto 1fr">
			<div class="flex flex-row justify-start items-center gap-4" hidden={!controls.canFilter}><FilterButton filters={controls.filters} websiteId={controls.websiteId} bounce={bounce ?? false} without={events ? '' : 'event'} events={events ?? false} only={false} /></div>
			<div class="flex flex-row justify-start md:justify-end items-center" style="grid-column:-2"><div class="contents" hidden={!date}><DateFilter date={controls.date} compare={compare ?? false} /></div>{children}</div>
		</div>
		<FilterBar filters={controls.filters} search={search} events={events ?? false} live={controls.canFilter} websiteId={controls.websiteId} />
	</div>
}

/** The filters in force, each with its own way out; `live` where they can be changed, and then they follow the address at once. */
export function FilterBar({ filters, search, events, live, websiteId }: { filters: FiltersView; search: string; events: boolean; live: boolean; websiteId: string }) @{
	let at = state('');
	const chips = computed(() => (live ? chipsAt(filters.chips, at || search, events) : filters.chips));
	let saving = state(false);
	const form = filterForm();
	<div class="bg-surface-sunken p-2 flex flex-row flex-wrap justify-between items-center gap-[var(--zen-gap)]" hidden={chips.length === 0} attach={onAddress} onMoved={(event: CustomEvent<string>) => (at = event.detail)}>
		<div class="md:w-auto flex flex-row flex-wrap items-center gap-2">
			@for (const chip of chips; key chip.key) {
				<div class="text-fg bg-interactive border border-edge rounded-[var(--zen-radius)] p-2 dark-theme flex flex-row justify-between items-center">
					<div class="flex flex-row items-center gap-4">
						<div class="flex flex-row items-center gap-2" style="max-width:min(500px, calc(100vw - 10rem));min-width:0;overflow:hidden">
							<span class="text-sm font-bold text-fg">{chip.label}</span>
							<span class="text-sm text-fg-muted">{chip.operator}</span>
							<span class="text-sm font-bold text-fg truncate">{chip.value}</span>
						</div>
						<button type="button" class="inline-flex items-center justify-center shrink-0 bg-transparent border-0 p-0 cursor-pointer text-inherit" aria-label={`${t('label.remove')} ${chip.label}`} onClick={() => open(chip.without)}><lucide.x class="w-3 h-3" /></button>
					</div>
				</div>
			}
		</div>
		<div class="flex flex-row items-center">
			<button type="button" class={button('zero')} aria-label={t('label.save-segment')} title={t('label.save-segment')} hidden={!filters.canSave} onClick={() => {
				form.website = websiteId;
				form.rows = filters.rows;
				form.match = filters.match;
				form.name = '';
				form.without = '';
				saving = true;
			}}><lucide.bookmark class="w-4 h-4" /></button>
			<button type="button" class={button('zero')} aria-label={t('label.clear-all')} title={t('label.clear-all')} onClick={() => open('')}><lucide.x class="w-4 h-4" /></button>
			<Dialog title={t('label.segment')} width="800px" tall open={saving} onChange={(next) => (saving = next)}>
				<SegmentForm onClose={() => (saving = false)} />
			</Dialog>
		</div>
	</div>
}
