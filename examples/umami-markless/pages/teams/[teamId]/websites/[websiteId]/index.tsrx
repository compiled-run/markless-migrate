// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Choose } from '#components/choice.tsrx';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { Controls } from '#components/website/controls.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { MetricPanel } from '#components/website/metric-panel.tsrx';
import { MetricsBar } from '#components/website/metrics-bar.tsrx';
import { ChartNotes } from '#components/notes/chart-notes.tsrx';
import { FullView } from '#components/website/full-view.tsrx';
import { WeekDots } from '#components/week-dots.tsrx';
import { WorldMap } from '#components/world-map.tsrx';
import { go } from '#lib/address.ts';
import { t } from '#lib/i18n.ts';
import { card } from '#lib/ui.ts';
import { loadOverview } from '#server/pages/overview.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId, and the same under a team. */
export default function WebsiteOverview({ params, url }: PageProps<{ websiteId: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const wide = computed(() => url.searchParams.get('view') ?? '');
	const websiteId = params.websiteId;
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${websiteId}`;
	const shell = computed(async () => loadShell(base, search));
	const view = computed(async () => loadOverview(websiteId, base, search));
	@try {
		<Shell shell={shell}>
			<title>{`${view.header.name} | Umami`}</title>
			<PageBody>
				<WebsiteHeader header={view.header} />
				<div class="flex flex-col gap-[var(--zen-gap)]">
					<Controls controls={view.controls} bounce={true} />
					<MetricsBar metrics={view.metrics} />
					<div class={card} style="min-height:520px">
						<div class="flex flex-row justify-end" style="min-height:0">
							<div hidden={!view.controls.date.units}>
								<Choose value={view.controls.date.units?.value ?? ''} options={view.controls.date.units?.options ?? []} name={t('label.unit')} width="100px" end onChange={(unit: string) => go({ unit })} />
							</div>
						</div>
						<ChartNotes chart={view.chart} websiteId={view.header.id} readonly={false} />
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
			</PageBody>
			<FullView view={wide} without="" websiteId={view.header.id} path={view.header.href} search={search} />
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
