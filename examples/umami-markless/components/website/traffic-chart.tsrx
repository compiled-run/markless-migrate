import type { Children } from '@markless/core';
import { computed, state } from '@markless/core';
import type { ChartView } from '../../server/charts.ts';
import { lucide } from '@markless/ui';
import { t } from '../../lib/i18n.ts';
import { button } from '../../lib/ui.ts';
import { go } from '../../lib/address.ts';
import { noteMarks } from '../../lib/notes.ts';
import { ChartLegend } from '../charts/legend.tsrx';
import { type Marker, timeChart } from '../../lib/chart.ts';

/** Visitors and views over the range. A press on a day opens it; the legend hides and shows a series. */
export function TrafficChart({ chart, children, onNotes }: { chart: ChartView; children?: Children; onNotes: (span: string) => void }) @{
	let hidden = state('');
	let markers = state<readonly Marker[]>([]);
	const notes = computed(() => noteMarks(chart, markers));
	// Named: handed on as `chart.series` the legend loses it when the page's range changes (umami-LOG.md, 66)
	const series = computed(() => chart.series);
	const name = computed(() => chart.series.map((one) => one.label).join(', '));
	<div class="flex flex-col gap-6">
		<div style="height:400px">
			<div style="position:relative;width:100%;height:100%;overflow:hidden">
				<canvas style="position:absolute;top:0px;left:0px" role="img" aria-label={name} attach={timeChart(chart, hidden)} onMarkers={(event: CustomEvent<readonly Marker[]>) => (markers = event.detail)}></canvas>
				@for (const mark of notes; key mark.at) {
					<div class="note-spot" style={mark.style}>
						<button type="button" class="note-mark" data-opens={mark.opens ? '' : undefined} aria-label={mark.label} onClick={() => mark.opens && go({ date: mark.opens, offset: undefined })}><span class="note-count" hidden={!mark.many}>{mark.many}</span></button>
						<div class="note-tip">
							@for (const note of mark.notes; key note.key) {
								<span class="flex flex-col gap-1"><b>{note.date}</b><span class={mark.many ? 'note-text' : 'note-full'}>{note.text}</span></span>
							}
							<button type="button" class={button('quiet', 'md', 'note-more')} onClick={() => onNotes(mark.span)}><span class="flex flex-row items-center gap-2"><lucide.maximize class="w-4 h-4" />{t('label.view')}</span></button>
						</div>
					</div>
				}
			</div>
		</div>
		<div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px">
			<div style="grid-column:2"><ChartLegend series={series} hidden={hidden} onChange={(next: string) => (hidden = next)} /></div>
			<div style="justify-self:end">{children}</div>
		</div>
	</div>
}
