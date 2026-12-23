import { computed, state } from '@markless/core';
import type { Slice } from '../../server/slices.ts';
import { pieChart } from '../../lib/pie.ts';

/** Shares of a whole as a ring, with their legend; a press on a name takes its slice out and puts it back. */
export function PieChart({ slices, height }: { slices: readonly Slice[]; height: string }) @{
	let hidden = state('');
	const legend = computed(() => slices.map(({ label, color }, i) => ({ key: String(i), label, color, off: hidden.split(' ').includes(String(i)) })));
	const name = computed(() => slices.map(({ label }) => label).join(', '));
	<div class="flex flex-col gap-6" hidden={slices.length === 0}>
		<div style={`height:${height}`}><div style="position:relative;width:100%;height:100%;overflow:hidden"><canvas style="position:absolute;top:0px;left:0px" role="img" aria-label={name} attach={pieChart(slices, hidden)}></canvas></div></div>
		<div class="flex flex-row flex-wrap justify-center gap-[var(--zen-gap)]" onClick={(event: MouseEvent) => {
			const at = (event.target as HTMLElement).closest('button')?.dataset.at;
			if (!at) return;
			const off = hidden.split(' ').filter(Boolean);
			hidden = (off.includes(at) ? off.filter((one) => one !== at) : [...off, at]).join(' ');
		}}>
			@for (const one of legend; key one.key) {
				<button type="button" class="flex flex-row items-center gap-2 text-sm bg-transparent border-0 p-0" data-at={one.key} aria-pressed={one.off ? 'false' : 'true'}>
					<span class="flex flex-row justify-center items-center relative w-3 h-3"><span class="rounded-full w-2 h-2" style={`background-color:${one.color}`}></span></span>
					<span class={one.off ? 'text-sm truncate text-fg-disabled' : 'text-sm truncate'} style="max-width:300px">{one.label}</span>
				</button>
			}
		</div>
	</div>
}
