import { computed } from '@markless/core';
import type { Series } from '../../server/charts.ts';

const DOTS: Readonly<Record<string, string>> = { visitors: 'rgba(38, 128, 235, 0.8)', views: 'rgba(38, 128, 235, 0.6)', oldViews: '#8601B0', oldVisitors: '#f15bb5' };
/** The lines of the time before come first, as they are drawn over the bars. */
const ORDER = (series: readonly Series[]) => [...series.filter(({ kind }) => kind.startsWith('old')), ...series.filter(({ kind }) => !kind.startsWith('old'))];

/** What each colour of a chart stands for; a press hides and shows it. `hidden` holds the kinds that are off. */
export function ChartLegend({ series, hidden, onChange }: { series: readonly Series[]; hidden: string; onChange: (hidden: string) => void }) @{
	const legend = computed(() => ORDER(series.filter(({ label }) => label)).map(({ kind, label, color, drawn }) => ({ kind, label, off: hidden.split(' ').includes(kind), dot: color ? `rgba(${color}, ${drawn === 'line' ? 0.3 : 0.8})` : (DOTS[kind] ?? '') })));
	<div class="flex flex-row flex-wrap justify-center gap-[var(--zen-gap)]" onClick={(event: MouseEvent) => {
		const kind = (event.target as HTMLElement).closest('button')?.dataset.kind;
		if (!kind) return;
		const off = hidden.split(' ').filter(Boolean);
		onChange((off.includes(kind) ? off.filter((one) => one !== kind) : [...off, kind]).join(' '));
	}}>
		@for (const one of legend; key one.kind) {
			<button type="button" class="flex flex-row items-center gap-2 text-sm bg-transparent border-0 p-0" data-kind={one.kind} aria-pressed={one.off ? 'false' : 'true'}>
				<span class="flex flex-row justify-center items-center relative w-3 h-3"><span class="rounded-full w-2 h-2" style={`background-color:${one.dot}`}></span></span>
				<span class={one.off ? 'text-sm truncate text-fg-disabled' : 'text-sm truncate'} style="max-width:300px">{one.label}</span>
			</button>
		}
	</div>
}
