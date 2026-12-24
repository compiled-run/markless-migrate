import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { JourneyPart, JourneysView } from '../../server/pages/journeys.ts';
import { onEscape } from '../../lib/behaviors.ts';
import { t } from '../../lib/i18n.ts';
import { journeyColumns, type Picked } from '../../lib/journey.ts';
import { loadPart } from '../../lib/parts.ts';
import { showTip } from '../../lib/tip.ts';
import { Choose } from '../choice.tsrx';
import { Dots } from '../loading.tsrx';
import { ToggleGroup } from '../toggle-group.tsrx';
import { Combo } from '../combo.tsrx';
import { Controls } from './controls.tsrx';
import { FullPanel } from './full-panel.tsrx';

const STEPS = ['2', '3', '4', '5', '6', '7'].map((value) => ({ value, label: value }));
const TYPES: Readonly<Record<string, string>> = { all: 'path,event', views: 'path', events: 'event' };

/** The ways visitors took, for a number of steps, from and to a page or an event if one is named. */
export function Journeys({ view, search }: { view: JourneysView; search: string }) @{
	let steps = state('3');
	let startStep = state('');
	let endStep = state('');
	let kind = state('all');
	const website = computed(() => view.site.id);
	const type = computed(() => TYPES[kind] ?? 'path');
	const wanted = computed(() => ({ steps, startStep, endStep, view: kind }));
	const own = computed(() => [steps, startStep, endStep, kind].join('\n') === view.part.of);
	const other = computed(async () => (own ? null : loadPart('journey', { website, query: search }, wanted)));
	const part = computed(() => other ?? view.part);
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<Controls controls={view.controls} search={search} />
		<div class="grid gap-[var(--zen-gap)]" style="grid-template-columns:repeat(3, minmax(0, 1fr))">
			<Choose value={steps} options={STEPS} label={t('label.steps')} width="100%" onChange={(next: string) => (steps = next)} />
			<Combo label={t('label.start-step')} placeholder="Select an item" of="value" type={type} value={startStep} onChange={(next: string) => (startStep = next)} />
			<Combo label={t('label.end-step')} placeholder="Select an item" of="value" type={type} value={endStep} onChange={(next: string) => (endStep = next)} />
		</div>
		<div class="flex flex-row justify-end"><ToggleGroup items={[{ id: 'all', label: t('label.all') }, { id: 'views', label: t('label.views') }, { id: 'events', label: t('label.events') }]} value={kind} onChange={(next: string) => (kind = next)} /></div>
		<FullPanel height="900px">
			<div style="position:relative;flex:1;min-height:0">
				@try {
					<Journey part={part} />
				} @pending {
					<Dots />
				} @catch {
					<p role="alert">{t('message.error')}</p>
				}
			</div>
		</FullPanel>
	</div>
}

/** A press on a step lights up every way through it; over one of those, the ways through both. */
function Journey({ part }: { part: JourneyPart }) @{
	let chosen = state<Picked>(null);
	let over = state<Picked>(null);
	const columns = computed(() => journeyColumns(part.paths, part.steps, chosen, over));
	const nodeOf = (event: Event): { at: number; name: string; picked: boolean; left: number; element: HTMLElement } | null => {
		const element = (event.target as HTMLElement).closest<HTMLElement>('[data-node]');
		return element ? { at: Number(element.dataset.at), name: element.dataset.node ?? '', picked: element.dataset.picked === 'true', left: Number(element.dataset.left), element } : null;
	};
	<div class="fades" style="height:100%" attach={onEscape} onEscaped={() => (chosen = null)}>
		<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={part.paths.length > 0}>{t('message.no-data-available')}</div>
		<div class="journey" hidden={part.paths.length === 0} data-chosen={chosen ? '' : undefined} data-over={over ? '' : undefined} onClick={(event: MouseEvent) => {
			const node = nodeOf(event);
			if (!node) return;
			chosen = chosen?.name === node.name && chosen.at === node.at ? null : { name: node.name, at: node.at };
			over = null;
		}} onPointerover={(event: PointerEvent) => {
			const node = nodeOf(event);
			const next = node?.picked ? { name: node.name, at: node.at } : null;
			if (over?.name !== next?.name || over?.at !== next?.at) over = next;
			const count = (event.target as HTMLElement).closest<HTMLElement>('.journey-count');
			if (!count || !node || node.left < 0) return showTip(null);
			const { left, width, top } = count.getBoundingClientRect();
			showTip({ title: `${100 - node.left}% ${t('label.dropoff').toLowerCase()}`, text: `${node.left}% ${t('label.conversion').toLowerCase()}` }, { x: left + width / 2, y: top - 8 });
		}} onPointerleave={() => {
			over = null;
			showTip(null);
		}}>
			@for (const column of columns; key column.key) {
				<div class="flex flex-col" hidden={!column.shown}>
					<div class="journey-head"><div class="journey-number">{column.key + 1}</div><div class="journey-visitors" title={String(column.title)}>{`${column.visitors} ${t('label.visitors')}`}</div></div>
					<div class="flex flex-col relative" style="height:100%">
						@for (const node of column.nodes; key node.key) {
							<div class="journey-place"><div class={`journey-node ${node.look}`} role="button" tabindex="0" aria-pressed={node.picked ? 'true' : 'false'} data-node={node.name} data-at={column.key} data-picked={node.picked ? 'true' : 'false'} data-left={node.left} onKeydown={(event: KeyboardEvent) => {
								if (event.key !== 'Enter' && event.key !== ' ') return;
								event.preventDefault();
								(event.currentTarget as HTMLElement).click();
							}}>
								<div class="flex flex-row items-center gap-[var(--zen-gap)]" style="max-width:200px" title={node.name}><span class="inline-flex shrink-0" hidden={!node.isPage}><lucide.file class="w-4 h-4" /></span><span class="bolt" hidden={node.isPage}></span><span class="text-sm truncate">{node.name}</span></div>
								<div class="journey-count" title={node.left < 0 ? String(node.title) : undefined}>{node.count}</div>
								@for (const line of node.lines; key line.key) {
									<div class={`journey-line ${line.look}`} style={line.style}><div class="journey-from"></div><div class="journey-middle" style={line.middle}></div><div class="journey-to"></div></div>
								}
							</div></div>
						}
					</div>
				</div>
			}
		</div>
	</div>
}
