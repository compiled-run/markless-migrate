import type { WeekView } from '../server/pages/overview.ts';
import { weekDots } from '../lib/dots.ts';

/** Visitors by weekday and hour, a dot for each hour. */
export function WeekDots({ week }: { week: WeekView }) @{
	<div class="grid gap-[var(--zen-gap)]" style="grid-template-columns:repeat(8, 1fr)" attach={weekDots}>
		<div class="flex flex-row">&nbsp;</div>
		@for (const day of week.days; key day) {
			<div class="flex flex-row justify-center items-center"><span class="text-sm font-bold text-center">{day}</span></div>
		}
		<div class="grid gap-1" style="grid-template-rows:repeat(24, 16px)">
			@for (const hour of week.hours; key hour) {
				<div class="flex flex-row justify-end"><span class="text-sm text-fg-muted">{hour}</span></div>
			}
		</div>
		@for (const column of week.columns; key column.key) {
			<div class="grid justify-center items-center gap-1" style="grid-template-rows:repeat(24, 16px)">
				@for (const hour of column.cells; key hour.key) {
					<div class="bg-surface-raised rounded-full flex flex-row justify-center items-center" style="margin:0 auto;width:16px;height:16px" tabindex="0" role="img" aria-label={hour.tip} data-tip={hour.tip}>
						<div class="week-dot bg-primary rounded-full" style={`--share:${hour.share.toFixed(3)}`}></div>
					</div>
				}
			</div>
		}
	</div>
}
