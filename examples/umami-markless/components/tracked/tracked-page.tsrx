import { lucide } from '@markless/ui';
import type { TrackedEditView, TrackedHeader, TrackedView } from '../../server/pages/tracked.ts';
import { go } from '../../lib/address.ts';
import { t } from '../../lib/i18n.ts';
import { button, card } from '../../lib/ui.ts';
import { Choose } from '../choice.tsrx';
import { SimpleShares } from '../settings/simple-shares.tsrx';
import { Controls } from '../website/controls.tsrx';
import { MetricPanel } from '../website/metric-panel.tsrx';
import { MetricsBar } from '../website/metrics-bar.tsrx';
import { TrafficChart } from '../website/traffic-chart.tsrx';
import { WorldMap } from '../world-map.tsrx';
import { TrackedForm } from './tracked-form.tsrx';

function Header({ header, actions }: { header: TrackedHeader; actions: boolean }) @{
	<div class="border-b border-edge py-6 mb-6 grid cols" style="--cols:1fr;--cols-md:1fr 1fr">
		<div class="flex flex-col gap-2">
			<div class="flex flex-row items-center gap-3">
				<span class="inline-flex text-fg-muted" hidden={header.kind !== 'links'}><lucide.link class="w-5 h-5" /></span>
				<span class="inline-flex text-fg-muted" hidden={header.kind === 'links'}><lucide.grid2x2 class="w-5 h-5" /></span>
				<h2 class="font-semibold tracking-tight text-lg md:text-2xl lg:text-3xl">{header.name}</h2>
			</div>
			<span class="text-sm text-fg-muted truncate" style="max-width:600px" title={header.url} hidden={!header.url}>{header.url}</span>
		</div>
		<div class="flex flex-row justify-end items-center">
			<div class="flex flex-row items-center gap-3" hidden={!actions}>
				<a href={header.edit} class={button()}><lucide.squarepen class="w-4 h-4" />{t('label.edit')}</a>
				<a href={header.view} target="_blank" rel="noreferrer" class={button()}><lucide.externallink class="w-4 h-4" />{t('label.view')}</a>
			</div>
		</div>
	</div>
}

/** What a link or a pixel counted. */
export function TrackedPage({ view, search, actions = true }: { view: TrackedView; search: string; actions?: boolean }) @{
	<div class="m-2 flex flex-col gap-[var(--zen-gap)]">
		<Header header={view.header} actions={actions} />
		<Controls controls={view.controls} search={search} />
		<MetricsBar metrics={view.metrics} />
		<div class={card}>
			<div class="flex flex-row justify-end" hidden={!view.controls.date.units}>
				<div><Choose value={view.controls.date.units?.value ?? ''} options={view.controls.date.units?.options ?? []} name="Unit" width="100px" end onChange={(unit: string) => go({ unit })} /></div>
			</div>
			<TrafficChart chart={view.chart} onNotes={() => undefined} />
		</div>
		<div class="tracked-panels grid gap-3">
			@for (const panel of view.panels; key panel.key) {
				<MetricPanel panel={panel} websiteId={view.header.id} path={view.header.href} search={search} />
			}
			<div class="bg-surface border border-edge rounded-[var(--zen-radius)] relative flex flex-col gap-[var(--zen-gap)] world-card" style="min-height:570px"><WorldMap countries={view.world} /></div>
		</div>
	</div>
}

/** A link's or pixel's own settings and its share links. */
export function TrackedEdit({ view }: { view: TrackedEditView }) @{
	<div class="flex flex-col" style="margin:8px auto;width:100%;max-width:800px">
		<div class="flex flex-row" style="margin-top:24px"><a href={view.header.href} class="text-sm flex flex-row items-center gap-2"><lucide.arrowleft class="w-4 h-4" />{view.what}</a></div>
		<Header header={view.header} actions={false} />
		<div class="flex flex-col gap-6">
			<div class={card}><TrackedForm kind={view.header.kind} host={view.host} id={view.header.id} name={view.header.name} url={view.header.url} given={view.header.slug} /></div>
			<div class={card}><SimpleShares path={`/${view.header.kind}/${view.header.id}/shares`} shares={view.shares} /></div>
		</div>
	</div>
}
