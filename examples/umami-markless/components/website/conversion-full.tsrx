import { computed, state } from '@markless/core';
import { lucide, modal } from '@markless/ui';
import type { Conversion, ConversionMore, ConversionRows } from '../../server/pages/conversions.ts';
import type { ChartView } from '../../server/charts.ts';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { button, cell, dialog, headCell } from '../../lib/ui.ts';
import { Held } from '../dialog.tsrx';
import { BarChart } from '../charts/bar-chart.tsrx';
import { Choose } from '../choice.tsrx';
import { Dots } from '../loading.tsrx';
import { TabRow } from '../tabs.tsrx';
import { ToggleGroup } from '../toggle-group.tsrx';

const BOX = `${dialog} full-screen`;
const EMPTY: Conversion = { id: '', name: '', strict: false, steps: [], cards: [], definition: null };
const LATER: ConversionMore = { cards: [], times: [] };

/** One goal or funnel over the whole window: every number of it, split by device and such, and over time. */
export function ConversionFull({ of, all, opened, website, search, onClose }: { of: string; all: readonly Conversion[]; opened: string; website: string; search: string; onClose: () => void }) @{
	const one = computed(() => all.find((each) => each.id === opened) ?? EMPTY);
	const open = computed(() => opened !== '');
	<modal.root open={open} onChange={(next: boolean) => next || onClose()}>
		<modal.backdrop class="dialog-back flat-back">
			<modal.content class={BOX} aria-label={one.name}>
				<Held open={open}>
					<Whole one={one} of={of} website={website} search={search} onClose={onClose} />
				</Held>
			</modal.content>
		</modal.backdrop>
	</modal.root>
}

function Whole({ one, of, website, search, onClose }: { one: Conversion; of: string; website: string; search: string; onClose: () => void }) @{
	let mode = state('first');
	let tab = state('breakdown');
	let field = state('device');
	const id = computed(() => one.id);
	const place = computed(() => ({ website, query: search }));
	const more = computed(async () => (id ? loadPart('conversion', place, { of, id }) : LATER));
	const rows = computed(async (): Promise<ConversionRows | null> => (id ? loadPart('conversion-rows', place, { of, id, field }) : null));
	const line = computed(async () => (id && tab === 'chart' ? loadPart('conversion-chart', place, { of, id }) : null));
	const middle = computed(() => one.steps.length > 2);
	<div class="flex flex-col gap-6">
		<div class="flex flex-row justify-between items-center gap-[var(--zen-gap)]">
			<div class="flex flex-col gap-2" style="min-width:0">
				<div class="flex flex-row items-center gap-[var(--zen-gap)]"><h2 class="font-semibold tracking-tight text-2xl">{one.name}</h2><span class="strict-badge" hidden={!one.strict}>{t('label.strict-order')}</span></div>
				<div class="flex flex-row items-center gap-2 text-fg-muted" style="min-width:0" hidden={of !== 'goals'}><span class="inline-flex shrink-0" hidden={!one.steps[0]?.isPage}><lucide.file class="w-4 h-4" /></span><span class="bolt" hidden={!!one.steps[0]?.isPage}></span><span class="truncate" title={one.steps[0]?.value}>{one.steps[0]?.value ?? ''}</span></div>
			</div>
			<div class="flex flex-row items-center gap-[var(--zen-gap)]">
				<div hidden={!middle}><ToggleGroup items={[{ id: 'first', label: t('label.from-first-step') }, { id: 'previous', label: t('label.from-previous-step') }]} value={mode} onChange={(next: string) => (mode = next)} /></div>
				<button type="button" class={button('quiet', 'sm')} aria-label={t('label.close')} onClick={() => onClose()}><lucide.x class="w-4 h-4" /></button>
			</div>
		</div>
		@try {
			<Numbers one={one} more={more} mode={mode} />
		} @pending {
			<Numbers one={one} more={LATER} mode={mode} />
		} @catch {
			<Numbers one={one} more={LATER} mode={mode} />
		}
		<div class="flex flex-col gap-6">
			<TabRow items={[{ id: 'breakdown', label: t('label.breakdown') }, { id: 'chart', label: t('label.conversion-over-time') }]} value={tab} label={one.name} onChange={(next: string) => (tab = next)} />
			<div class="flex flex-col gap-[var(--zen-gap)]" hidden={tab !== 'breakdown'}>
				<div class="flex flex-row" style="width:200px"><Choose value={field} name={t('label.breakdown')} width="100%" options={['device', 'browser', 'os', 'country'].map((value) => ({ value, label: t(`label.${value}`) }))} onChange={(next: string) => (field = next)} /></div>
				@try {
					<Rows one={one} table={rows} mode={mode} />
				} @pending {
					<div style="position:relative;min-height:200px"><Dots /></div>
				} @catch {
					<p role="alert">{t('message.error')}</p>
				}
			</div>
			<div hidden={tab !== 'chart'} style="position:relative;min-height:320px">
				@try {
					<Over chart={line?.chart ?? null} />
				} @pending {
					<Dots />
				} @catch {
					<p role="alert">{t('message.error')}</p>
				}
			</div>
		</div>
	</div>
}

/** The main numbers and, for a funnel, its steps as bars that narrow. */
function Numbers({ one, more, mode }: { one: Conversion; more: ConversionMore; mode: string }) @{
	const cards = computed(() => [...one.cards, ...more.cards]);
	const steps = computed(() => (one.steps.length > 1 ? one.steps.map((step, i) => ({ ...step, time: more.times.at(i) ?? '' })) : []));
	<div class="flex flex-col gap-6">
		<div class="bg-surface border border-edge rounded-[var(--zen-radius)] overflow-hidden">
			<div class="full-cards grid" style={`--cards:${cards.length}`}>
				@for (const each of cards; key each.key) {
					<div class="flex flex-col justify-center px-6 py-4 gap-2" style="min-width:0" data-card={each.key}>
						<span class="font-bold text-nowrap">{each.label}</span>
						<div class="flex flex-row items-baseline gap-3" style="min-width:0">
							<span class="text-4xl font-bold text-nowrap" title={each.title}>{each.text}</span>
							<span class="inline-flex shrink-0 text-fg-muted" hidden={each.isPage !== true}><lucide.file class="w-4 h-4" /></span>
							<span class="bolt text-fg-muted" hidden={each.isPage !== false}></span>
							<span class="text-fg-muted truncate" title={each.note} hidden={!each.note}>{each.note}</span>
						</div>
					</div>
				}
			</div>
		</div>
		<div class="flex flex-col gap-2" hidden={steps.length === 0}>
			@for (const step of steps; key step.key) {
				<div class="flex flex-col gap-2">
					<div class="full-step" hidden={!step.fell}>
						<div></div>
						<div class="flex flex-row justify-center items-center gap-[var(--zen-gap)]">
							<div class="change px-2 py-1 self-start flex flex-row items-center gap-2" data-look="bad"><span class="change-way inline-flex items-center justify-center shrink-0" data-way="down"><lucide.arrowright class="w-4 h-4" /></span><span>{step.fell}</span></div>
							<div class="flex flex-row items-center gap-1 text-fg-muted" title={t('label.median-time-to-convert')} hidden={!step.time}><lucide.clock class="w-4 h-4" /><span>{step.time}</span></div>
						</div>
						<div></div>
					</div>
					<div class="full-step">
						<div class="flex flex-row items-center gap-[var(--zen-gap)]" style="min-width:0"><span class="font-bold text-fg-muted">{step.key + 1}</span><span class="inline-flex shrink-0" hidden={!step.isPage}><lucide.file class="w-4 h-4" /></span><span class="bolt" hidden={step.isPage}></span><span class="truncate" title={step.value}>{step.value}</span></div>
						<div class="flex flex-row justify-center"><div class="full-bar" style={`width:${step.all * 100}%;min-width:${step.all > 0 ? 2 : 0}px`}></div></div>
						<div class="flex flex-col items-end"><span class="font-bold text-3xl">{mode === 'first' ? step.percent : step.fromPrevious}</span><span class="text-fg-muted" title={step.title}>{step.count}</span></div>
					</div>
				</div>
			}
		</div>
	</div>
}

function Rows({ one, table, mode }: { one: Conversion; table: ConversionRows | null; mode: string }) @{
	const isGoal = computed(() => one.steps.length === 1);
	const heads = computed(() => (one.steps.length === 1 ? [] : one.steps));
	const rows = computed(() => (table?.rows ?? []).map((row) => ({ ...row, shares: mode === 'previous' && row.previous.length ? row.previous : row.first })));
	const template = computed(() => (one.steps.length === 1 ? 'minmax(160px, 1fr) 140px minmax(200px, 2fr)' : `minmax(160px, 1fr) ${one.steps.map(() => '1fr').join(' ')} 140px`));
	<div style="overflow-x:auto">
		<div role="table" aria-label={table?.label ?? ''} class="data-table grid w-full relative text-sm" style={`--grid-cols:${template}`}>
			<div role="row" class="grid-row border-b border-edge">
				<div role="columnheader" class={headCell}>{table?.label ?? ''}</div>
				<div role="columnheader" class={headCell} hidden={!isGoal}>{t('label.visitors')}</div>
				@for (const step of heads; key step.key) {
					<div role="columnheader" class={headCell}><div class="flex flex-row items-center gap-[var(--zen-gap)]" style="min-width:0"><span class="font-bold text-fg-muted">{step.key + 1}</span><span class="inline-flex shrink-0" hidden={!step.isPage}><lucide.file class="w-4 h-4" /></span><span class="bolt" hidden={step.isPage}></span><span class="truncate" title={step.value}>{step.value}</span></div></div>
				}
				<div role="columnheader" class={headCell}>{t('label.conversion-rate')}</div>
			</div>
			@for (const row of rows; key row.key) {
				<div role="row" class="grid-row border-b border-edge-muted min-h-10">
					<div role="cell" class={cell}><div class="flex flex-row items-center gap-3" style="min-width:0"><span class="inline-flex shrink-0" hidden={row.glyph !== 'help'}><lucide.circlequestionmark size={16} /></span><img src={row.icon || undefined} class={row.icon.includes('/country/') ? '' : 'grid-icon'} alt="" hidden={!row.icon} /><span class="truncate">{row.text}</span></div></div>
					<div role="cell" class={cell} title={row.title} hidden={!isGoal}>{row.visitors}</div>
					@for (const share of row.shares; key share.key) {
						<div role="cell" class={cell}><div class="flex flex-col gap-1" style="width:100%;padding-right:24px">
							<div class="flex flex-row justify-between items-baseline gap-2"><span class="font-bold">{share.percent}</span><span class="text-fg-muted" title={share.title}>{share.count}</span></div>
							<div class="bar"><div style={`width:${share.part * 100}%;opacity:${share.base ? 0.35 : 1}`}></div></div>
						</div></div>
					}
					<div role="cell" class={cell} hidden={isGoal}><span class="font-bold">{row.rate}</span></div>
				</div>
			}
		</div>
		<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={rows.length > 0}>{t('message.no-data-available')}</div>
	</div>
}

/** Drawn once its tab is open. */
function Over({ chart }: { chart: ChartView | null }) @{
	@if (chart) {
		<BarChart chart={chart} height={320} />
	}
}
