import type { Children } from '@markless/core';
import { computed, state } from '@markless/core';
import type { ChartView } from '../../server/pages/overview.ts';
import { lucide } from '@markless/ui';
import { t } from '../../lib/i18n.ts';
import { button } from '../../lib/ui.ts';
import { go } from '../../lib/address.ts';
import { noteMarks } from '../../lib/notes.ts';
import { type Marker, trafficChart } from '../../lib/chart.ts';

const DOTS = { visitors: 'rgba(38, 128, 235, 0.8)', views: 'rgba(38, 128, 235, 0.6)', oldViews: '#8601B0', oldVisitors: '#f15bb5' };

/** Visitors and views over the range. A press on a day opens it; the legend hides and shows a series. */
export function TrafficChart({ chart, children, onNotes }: { chart: ChartView; children?: Children; onNotes: (span: string) => void }) @{
	let hidden = state('');
	let markers = state<readonly Marker[]>([]);
	const legend = computed(() => chart.series.map(({ kind, label }) => ({ kind, label, off: hidden.split(' ').includes(kind) })));
	const notes = computed(() => noteMarks(chart, markers));
	const name = computed(() => legend.map((one) => one.label).join(', '));
	<div class="flex flex-col gap-6">
		<div style="height:400px">
			<div style="position:relative;width:100%;height:100%;overflow:hidden">
				<canvas style="position:absolute;top:0px;left:0px" role="img" aria-label={name} attach={trafficChart(chart, hidden)} onMarkers={(event: CustomEvent<readonly Marker[]>) => (markers = event.detail)}></canvas>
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
			<div style="grid-column:2" class="flex flex-row flex-wrap justify-center gap-[var(--zen-gap)]">
				@for (const one of legend; key one.kind) {
					<button type="button" class="flex flex-row items-center gap-2 text-sm bg-transparent border-0 p-0" aria-pressed={one.off ? 'false' : 'true'} onClick={() => (hidden = one.off ? hidden.replace(one.kind, '').trim() : `${hidden} ${one.kind}`.trim())}>
						<span class="flex flex-row justify-center items-center relative w-3 h-3"><span class="rounded-full w-2 h-2" style={`background-color:${DOTS[one.kind]}`}></span></span>
						<span class={one.off ? 'text-sm truncate text-fg-disabled' : 'text-sm truncate'} style="max-width:300px">{one.label}</span>
					</button>
				}
			</div>
			<div style="justify-self:end">{children}</div>
		</div>
	</div>
}
