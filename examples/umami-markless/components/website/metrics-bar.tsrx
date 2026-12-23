import { lucide } from '@markless/ui';
import type { Metric } from '../../server/pages/overview.ts';
import { countFrom, countTo } from '../../lib/count.ts';

/** The page's main numbers side by side, each with how it changed. */
export function MetricsBar({ metrics }: { metrics: readonly Metric[] }) @{
	<div class="bg-surface border border-edge rounded-[var(--zen-radius)] overflow-hidden">
		<div class="metrics grid" style="grid-template-columns:repeat(auto-fit, minmax(160px, 1fr))">
			@for (const one of metrics; key one.key) {
				<div class="px-6 py-4 flex flex-col justify-center gap-2" data-metric={one.key}>
					<div class="flex flex-row justify-between items-center"><span class="text-sm font-bold text-nowrap">{one.label}</span><span class="metric-note inline-flex text-fg" data-hint={one.note} tabindex="0" role="img" aria-label={one.note} hidden={!one.note}><lucide.info class="w-4 h-4" /></span></div>
					<span class="text-4xl font-bold text-nowrap"><span title={one.title} data-count={one.value} data-kind={one.kind} data-unit={one.unit} onBeforeUpdate={countFrom} onAfterUpdate={countTo}>{one.text}</span></span>
					@if (one.change) {
						<div class="change px-2 py-1 self-start flex flex-row items-center gap-2" data-look={one.change.look} title={one.change.title}>
							<span class="change-way inline-flex items-center justify-center shrink-0" data-way={one.change.way}><lucide.arrowright class="w-4 h-4" /></span>
							<span class="text-sm" data-count={one.change.percent} data-kind="whole" onBeforeUpdate={countFrom} onAfterUpdate={countTo}>{one.change.text}</span>
						</div>
					}
				</div>
			}
		</div>
	</div>
}
