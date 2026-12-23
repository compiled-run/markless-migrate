import { computed, state } from '@markless/core';
import { lucide, select } from '@markless/ui';
import type { DateControl } from '../server/dates.ts';
import { go } from '../lib/address.ts';
import { isoToday, lastDay } from '../lib/calendar.ts';
import { rangeOfDays } from '../lib/dates.ts';
import { t } from '../lib/i18n.ts';
import { button, choiceOption, popup, selectTrigger } from '../lib/ui.ts';
import { Calendar } from './calendar.tsrx';
import { Choose } from './choice.tsrx';
import { Dialog } from './dialog.tsrx';
import { ToggleGroup } from './toggle-group.tsrx';

const FIRST = '2000-01-01';

/**
 * The range a page is about: a step back and forward, the list of ranges, a calendar for any other.
 * The list is the kit's select written out, not <Choose>: a select inside a component of one's own does not follow a
 * value that comes from another component's state (umami-LOG.md, finding 25).
 */
export function DateFilter({ date, compare, onPick }: { date: DateControl; compare: boolean; onPick?: (range: string) => void }) @{
	let picking = state(false);
	let days = state({ mode: 'range', from: date.from, to: date.to, today: date.today });
	let asked = state({ value: '', over: '' });
	const current = computed(() => `${date.selected} ${date.text}`);
	const waiting = computed(() => asked.value !== '' && asked.over === current);
	const value = computed(() => (picking ? 'picking' : waiting ? asked.value : date.selected));
	const text = computed(() => (waiting ? (date.options.find((one) => one.value === asked.value)?.label ?? '') : date.text));
	const comparing = computed(() => (compare && !date.isAllTime ? [{ key: 'compare', value: date.compare }] : []));
	const icon = computed(() => (!waiting && date.calendar ? 'calendar' : ''));
	// Named: a prop read in a handler that also calls a callback is undefined when the parent only hands it on (umami-LOG.md, 72)
	const given = computed(() => date);
	const choose = (next: string) => {
		if (next === 'custom') {
			days = { mode: given.from === given.to ? 'day' : 'range', from: given.from, to: given.to, today: isoToday() };
			picking = true;
			return;
		}
		asked = { value: next, over: current };
		if (onPick) onPick(next);
		else if (next === 'all') go({ date: given.all, offset: undefined, page: 1 });
		else go({ date: next, offset: undefined, unit: undefined, page: 1 });
	};
	<div attach={() => {
		const forget = () => (asked = { value: '', over: '' });
		window.addEventListener('popstate', forget);
		return () => window.removeEventListener('popstate', forget);
	}}><div class="flex flex-row flex-wrap gap-[var(--zen-gap)]">
		<div class="flex flex-row gap-1" hidden={!date.arrows}>
			<button type="button" class={button('outline')} aria-label={t('label.previous')} onClick={() => go({ offset: date.offset - 1 })}><lucide.chevronleft class="w-4 h-4" /></button>
			<button type="button" class={button('outline')} aria-label="Next" disabled={date.last} onClick={() => go({ offset: date.offset + 1 })}><lucide.chevronright class="w-4 h-4" /></button>
		</div>
		<div class="min-w-[140px] date-choice">
			<select.root value={value} onChange={choose} onOpenChange={() => {}} class="choose">
				<select.trigger role="combobox" class={selectTrigger} aria-label={t('label.date-range')}>
					<span class="flex flex-row items-center gap-3 truncate text-start">
						<span class="inline-flex items-center justify-center shrink-0" hidden={icon !== 'calendar'}><lucide.calendar class="w-4 h-4" /></span>
						<span class="truncate">{text}</span>
					</span>
					<lucide.chevrondown class="w-4 h-4 text-fg-muted" />
				</select.trigger>
				<select.content class={popup}>
					<div class="grid gap-1 p-1">
						@for (const one of date.options; key one.value) {
							<div class={one.divider ? 'border-t border-edge-muted pt-1' : ''} role="presentation">
								<select.item value={one.value} class={choiceOption}>
									<select.itemlabel>{one.label}</select.itemlabel>
									<select.itemindicator class="mark"><lucide.check class="w-4 h-4" /></select.itemindicator>
								</select.item>
							</div>
						}
					</div>
				</select.content>
			</select.root>
		</div>
		<div class="contents">
		@for (const one of comparing; key one.key) {
			<div class="flex flex-row items-center gap-[var(--zen-gap)]">
				<span class="text-sm font-bold">VS</span>
				<Choose value={one.value} name={t('label.compare')} width="200px" options={[{ value: 'prev', label: t('label.previous-period') }, { value: 'yoy', label: t('label.previous-year') }]} onChange={(next: string) => go({ compare: next })} />
			</div>
		}
		</div>
	</div>
		<Dialog small title={t('label.custom-range')} quiet width="auto" open={picking} onChange={(next) => (picking = next)}>
			<RangeForm days={days} onDays={(next: Days) => (days = next)} onClose={() => (picking = false)} onPick={(value: string) => {
				picking = false;
				if (onPick) onPick(value);
				else go({ date: value, offset: undefined, unit: undefined, page: 1 });
			}} />
		</Dialog>
	</div>
}

export type Days = { readonly mode: string; readonly from: string; readonly to: string; readonly today: string };

export function RangeForm({ days, onDays, onPick, onClose }: { days: Days; onDays: (days: Days) => void; onPick: (range: string) => void; onClose: () => void }) @{
	const range = computed(() => days.mode === 'range');
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<div class="flex flex-row justify-center">
			<ToggleGroup value={days.mode} onChange={(next: string) => onDays({ ...days, mode: next })} items={[{ id: 'day', label: t('label.single-day') }, { id: 'range', label: t('label.date-range') }]} />
		</div>
		<div class="flex flex-col">
			<Calendar range={range} from={days.from} to={range ? days.to : ''} today={days.today} min={FIRST} max={lastDay()} onChange={(next: { from: string; to: string }) => onDays({ ...days, ...next })} />
		</div>
		<div class="flex flex-row justify-end gap-[var(--zen-gap)]">
			<button type="button" class={button()} onClick={() => onClose()}>{t('label.cancel')}</button>
			<button type="button" class={button('primary')} disabled={!days.from} onClick={() => onPick(rangeOfDays(days.from, range ? days.to || days.from : days.from))}>{t('label.apply')}</button>
		</div>
	</div>
}
