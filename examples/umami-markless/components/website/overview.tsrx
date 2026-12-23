import type { OverviewView } from '../../server/pages/overview.ts';
import { go } from '../../lib/address.ts';
import { t } from '../../lib/i18n.ts';
import { card } from '../../lib/ui.ts';
import { Choose } from '../choice.tsrx';
import { ChartNotes } from '../notes/chart-notes.tsrx';
import { WeekDots } from '../week-dots.tsrx';
import { WorldMap } from '../world-map.tsrx';
import { Controls } from './controls.tsrx';
import { MetricPanel } from './metric-panel.tsrx';
import { MetricsBar } from './metrics-bar.tsrx';

/** What a site's first page shows under its header; a share page shows the same with nothing to change. */
export function Overview({ view, search, readonly }: { view: OverviewView; search: string; readonly: boolean }) @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<Controls controls={view.controls} bounce={true} />
		<MetricsBar metrics={view.metrics} />
		<div class={card} style="min-height:520px">
			<div class="flex flex-row justify-end" style="min-height:0">
				<div hidden={!view.controls.date.units}>
					<Choose value={view.controls.date.units?.value ?? ''} options={view.controls.date.units?.options ?? []} name={t('label.unit')} width="100px" end onChange={(unit: string) => go({ unit })} />
				</div>
			</div>
			<ChartNotes chart={view.chart} websiteId={view.header.id} readonly={readonly} />
		</div>
		<div class="grid gap-3">
			<div class="panel-pair grid gap-3">
				@for (const panel of view.panels; key panel.key) {
					<MetricPanel panel={panel} websiteId={view.header.id} path={view.header.href} search={search} />
				}
			</div>
			<div class="panel-world grid gap-3" style="min-height:570px">
				<div class="bg-surface border border-edge rounded-[var(--zen-radius)] relative flex flex-col gap-[var(--zen-gap)] world-card"><WorldMap countries={view.world} /></div>
				<div class={card}>
					<h2 class="font-semibold tracking-tight text-2xl">{t('label.traffic')}</h2>
					<div class="border-b border-edge mb-4 flex flex-row"></div>
					<WeekDots week={view.week} />
				</div>
			</div>
		</div>
	</div>
}
