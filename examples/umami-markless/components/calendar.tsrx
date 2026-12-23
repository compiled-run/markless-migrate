import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import { addMonths, monthsOf, stepDays, weekdays } from '../lib/calendar.ts';
import { locale } from '../lib/i18n.ts';
import { button } from '../lib/ui.ts';

const NAV = button('quiet', 'icon-xs', 'size-7 p-0 select-none');
const DAY = 'day items-center justify-center whitespace-nowrap shrink-0 cursor-pointer transition-all outline-none disabled:pointer-events-none disabled:opacity-50 bg-transparent hover:bg-interactive relative isolate z-10 flex aspect-square w-full rounded border-0 font-normal leading-none text-sm focus-visible:ring-[3px] focus-visible:ring-focus-ring/50';

/** A month to pick a day from, or two to pick the first and last day of a range from. */
export function Calendar({ from, to, range, today, min, max, onChange }: { today: string; from: string; to: string; range: boolean; min: string; max: string; onChange: (days: { from: string; to: string }) => void }) @{
	const language = locale();
	const start = computed(() => (range ? addMonths((to || from) < today ? to || from : today, -1) : addMonths(from || today, 0)));
	let at = state({ first: start, range });
	const first = computed(() => (at.range === range ? at.first : start));
	const turn = (months: number) => (at = { first: addMonths(first, months), range });
	const months = computed(() => monthsOf({ today, first, count: range ? 2 : 1, from, to, min, max, locale: language, range }));
	// Named: a prop read in a handler that also calls a callback is undefined when the parent only hands it on (umami-LOG.md, 72)
	const chosen = computed(() => ({ from, to, range }));
	const pick = (iso: string) => {
		if (!chosen.range) onChange({ from: iso, to: iso });
		else if (!chosen.from || chosen.to) onChange({ from: iso, to: '' });
		else onChange(iso < chosen.from ? { from: iso, to: chosen.from } : { from: chosen.from, to: iso });
	};
	<div class="w-fit max-w-full text-sm" style="margin:0 auto;--cell-size:2rem" onKeydown={(event: KeyboardEvent) => stepDays(event)}>
		<div class="relative flex flex-col gap-4 md:flex-row">
			<nav class="absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1" aria-label="Navigation bar" style="z-index:11">
				<button type="button" class={NAV} aria-label="Go to the Previous Month" onClick={() => turn(-1)}><lucide.chevronleft class="size-4" /></button>
				<button type="button" class={NAV} aria-label="Go to the Next Month" onClick={() => turn(1)}><lucide.chevronright class="size-4" /></button>
			</nav>
			@for (const month of months; key month.key) {
				<div class="flex w-full flex-col gap-4">
					<div class="flex w-full items-center justify-center font-medium" style="height:var(--cell-size);padding:0 var(--cell-size)"><span class="select-none font-medium text-sm" role="status" aria-live="polite">{month.title}</span></div>
					<table role="grid" aria-label={month.title} class="calendar w-full border-collapse">
						<thead aria-hidden="true"><tr class="flex">
							@for (const day of weekdays(language); key day.key) {
								<th scope="col" class="flex-1 select-none rounded text-[0.8rem] font-normal text-fg-muted">{day.short}</th>
							}
						</tr></thead>
						<tbody>
							@for (const week of month.weeks; key week.key) {
								<tr class="mt-2 flex w-full">
									@for (const day of week.days; key day.iso) {
										<td role="gridcell" class={day.outside ? 'day-cell relative aspect-square w-full select-none p-0 text-center text-fg-muted' : 'day-cell relative aspect-square w-full select-none p-0 text-center'} data-look={day.look} data-today={day.today ? '' : undefined} style={day.hidden ? 'visibility:hidden' : undefined}>
											<button type="button" class={DAY} data-day={day.iso} aria-label={day.name} disabled={day.off || day.hidden} onClick={() => pick(day.iso)}>{day.text}</button>
										</td>
									}
								</tr>
							}
						</tbody>
					</table>
				</div>
			}
		</div>
	</div>
}
