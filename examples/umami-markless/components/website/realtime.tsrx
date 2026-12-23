import { computed, state } from '@markless/core';
import type { RealtimeView } from '../../server/pages/realtime.ts';
import { t } from '../../lib/i18n.ts';
import { loadLive } from '../../lib/live.ts';
import { card } from '../../lib/ui.ts';
import { WorldMap } from '../world-map.tsrx';
import { MetricList } from './metric-list.tsrx';
import { MetricsBar } from './metrics-bar.tsrx';
import { RealtimeLog } from './realtime-log.tsrx';
import { TrafficChart } from './traffic-chart.tsrx';

/** The last half hour of a site. The page brings the first answer; every ten seconds the browser asks for the next. */
export function Realtime({ first, websiteId, domain }: { first: RealtimeView; websiteId: string; domain: string }) @{
	let tick = state(0);
	const view = computed(async ({ signal }) => (tick === 0 ? first : loadLive(websiteId, domain, signal)));
	<div attach={() => {
		const timer = setInterval(() => {
			if (!document.hidden) tick++;
		}, 10_000);
		return () => clearInterval(timer);
	}}>
		@try {
			<div class="grid gap-3">
				<MetricsBar metrics={view.metrics} />
				<div class={card}><TrafficChart chart={view.chart} onNotes={() => {}} /></div>
				<div class={card}><RealtimeLog log={view.log} /></div>
				<div class="panel-pair panel-fit grid gap-3">
					<div class={card}><MetricList rows={view.pages} title={t('label.pages')} metric={t('label.views')} /></div>
					<div class={card}><MetricList rows={view.referrers} title={t('label.referrers')} metric={t('label.views')} /></div>
				</div>
				<div class="panel-third grid gap-3">
					<div class={card}><MetricList rows={view.countries} title={t('label.countries')} metric={t('label.visitors')} /></div>
					<div class="bg-surface border border-edge rounded-[var(--zen-radius)] relative flex flex-col gap-[var(--zen-gap)] world-card panel-wide"><WorldMap countries={view.world} /></div>
				</div>
			</div>
		} @catch {
			<p role="alert" class="p-6">{t('message.error')}</p>
		}
	</div>
}
