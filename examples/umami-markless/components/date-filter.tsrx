import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { DateControl } from '../server/dates.ts';
import { go } from '../lib/address.ts';
import { lastDay } from '../lib/calendar.ts';
import { rangeOfDays } from '../lib/dates.ts';
import { t } from '../lib/i18n.ts';
import { button } from '../lib/ui.ts';
import { Calendar } from './calendar.tsrx';
import { Choose } from './choice.tsrx';
import { Dialog } from './dialog.tsrx';
import { ToggleGroup } from './toggle-group.tsrx';

/** The range a page is about: a step back and forward, the list of ranges, a calendar for any other. */
export function DateFilter({ date, compare = false }: { date: DateControl; compare?: boolean }) @{
	let picking = state(false);
	let asked = state({ value: '', over: '' });
	const current = computed(() => `${date.selected} ${date.text}`);
	const waiting = computed(() => asked.value !== '' && asked.over === current);
	const value = computed(() => (picking ? 'custom' : waiting ? asked.value : date.selected));
	const text = computed(() => (waiting ? (date.options.find((one) => one.value === asked.value)?.label ?? '') : date.text));
	const icon = computed(() => (!waiting && date.calendar ? 'calendar' : ''));
	const choose = (next: string) => {
		if (next === 'custom') {
			picking = true;
			return;
		}
		asked = { value: next, over: current };
		if (next === 'all') go({ date: date.all, offset: undefined, page: 1 });
		else go({ date: next, offset: undefined, unit: undefined, page: 1 });
	};
	<div class="flex flex-row flex-wrap gap-[var(--zen-gap)]">
		<div class="flex flex-row gap-1" hidden={!date.arrows}>
			<button type="button" class={button('outline')} aria-label={t('label.previous')} onClick={() => go({ offset: date.offset - 1 })}><lucide.chevronleft class="w-4 h-4" /></button>
			<button type="button" class={button('outline')} aria-label={t('label.next')} disabled={date.last} onClick={() => go({ offset: date.offset + 1 })}><lucide.chevronright class="w-4 h-4" /></button>
		</div>
		<div class="min-w-[140px] date-choice"><Choose value={value} text={text} options={date.options} onChange={choose} name={t('label.date-range')} icon={icon} /></div>
		@if (compare && !date.isAllTime) {
			<div class="flex flex-row items-center gap-[var(--zen-gap)]">
				<span class="text-sm font-bold">VS</span>
				<Choose value={date.compare} name={t('label.compare')} width="200px" options={[{ value: 'prev', label: t('label.previous-period') }, { value: 'yoy', label: t('label.previous-year') }]} onChange={(next: string) => go({ compare: next })} />
			</div>
		}
		<Dialog title={t('label.custom-range')} quiet width="auto" open={picking} onChange={(next) => (picking = next)}>
			@if (picking) {
				<RangeForm from={date.from} to={date.to} onClose={() => (picking = false)} onPick={(value: string) => {
					picking = false;
					go({ date: value, offset: undefined, unit: undefined, page: 1 });
				}} />
			}
		</Dialog>
	</div>
}

export function RangeForm({ from, to, onPick, onClose }: { from: string; to: string; onPick: (range: string) => void; onClose: () => void }) @{
	let mode = state(from === to ? 'day' : 'range');
	let start = state(from);
	let end = state(to);
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<div class="flex flex-row justify-center">
			<ToggleGroup value={mode} onChange={(next: string) => (mode = next)} items={[{ id: 'day', label: t('label.single-day') }, { id: 'range', label: t('label.date-range') }]} />
		</div>
		<div class="flex flex-col">
			@if (mode === 'day') {
				<Calendar from={start} max={lastDay()} onChange={(days: { from: string; to: string }) => {
					start = days.from;
					end = days.from;
				}} />
			} @else {
				<Calendar range from={start} to={end} max={lastDay()} onChange={(days: { from: string; to: string }) => {
					start = days.from;
					end = days.to;
				}} />
			}
		</div>
		<div class="flex flex-row justify-end gap-[var(--zen-gap)]">
			<button type="button" class={button()} onClick={() => onClose()}>{t('label.cancel')}</button>
			<button type="button" class={button('primary')} disabled={!start} onClick={() => onPick(rangeOfDays(start, mode === 'day' ? start : end || start))}>{t('label.apply')}</button>
		</div>
	</div>
}
