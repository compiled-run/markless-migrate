import { Link } from '@markless/router';
import { lucide } from '@markless/ui';
import type { MetricRow } from '../../server/metric-rows.ts';
import { rememberWord } from '../../lib/chips.ts';
import { countFrom, countTo } from '../../lib/count.ts';
import { t } from '../../lib/i18n.ts';

/** What a row is about: its picture and words; a press narrows the page to it, the arrow opens it elsewhere. */
export function RowLabel({ text, href, icon, glyph, look, external }: Pick<MetricRow, 'text' | 'href' | 'icon' | 'glyph' | 'look' | 'external'>) @{
	<div class={look === 'muted' ? 'row-label flex flex-row items-center gap-[var(--zen-gap)] text-fg-muted' : 'row-label flex flex-row items-center gap-[var(--zen-gap)]'} style="min-width:0">
		@if (glyph === 'help') {
			<lucide.circlequestionmark size={16} class="shrink-0" />
		} @else if (glyph === 'share') {
			<lucide.share2 size={16} class="shrink-0" />
		} @else if (icon) {
			<img src={icon} alt="" class={icon.includes('/country/') ? 'shrink-0' : 'metric-icon shrink-0'} loading="lazy" onError={(event: Event) => ((event.currentTarget as HTMLElement).style.visibility = 'hidden')} />
		}
		@if (href) {
			<span class={look === 'bold' ? 'text-sm truncate font-bold' : 'text-sm truncate'} title={text}><Link href={href as '/websites'} replace prefetch="intent" onClick={rememberWord}>{text}</Link></span>
		} @else {
			<span class={look === 'bold' ? 'text-sm font-bold' : 'text-sm'} title={text}>{text}</span>
		}
		@if (external) {
			<a href={external} target="_blank" rel="noreferrer noopener" class="row-out text-fg-muted" aria-label={external}><lucide.externallink class="w-4 h-4" /></a>
		}
	</div>
}

/** The most frequent values of one kind, with their share unless told otherwise. */
export function MetricList({ rows, title, metric, shares = true }: { rows: readonly MetricRow[]; title: string; metric: string; shares?: boolean }) @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<div class="pl-2 grid justify-between items-center" style="grid-template-columns:1fr 100px">
			<span class="text-sm font-bold">{title}</span>
			<span class="text-sm font-bold text-center">{metric}</span>
		</div>
		<div class="flex flex-col gap-1">
			@for (const row of rows; key row.key) {
				<div class="rounded-[var(--zen-radius)] pl-2 hover:bg-surface-sunken grid items-center gap-[var(--zen-gap)]" style={shares ? 'grid-template-columns:minmax(0, 1fr) 50px 50px' : 'grid-template-columns:minmax(0, 1fr) 100px'}>
					<RowLabel text={row.text} href={row.href} icon={row.icon} glyph={row.glyph} look={row.look} external={row.external} />
					<div class={shares ? 'flex flex-row justify-end items-center' : 'flex flex-row justify-center items-center'} style="height:30px">
						<div class="flex flex-row items-center mr-3" hidden={!row.change}>
							<div class="change px-2 py-1 self-start flex flex-row items-center gap-2" data-look={row.change?.look}>
								<span class="change-way inline-flex items-center justify-center shrink-0" data-way={row.change?.way ?? ''}><lucide.arrowright class="w-4 h-4" /></span>
								<span class="text-sm">{row.change?.text ?? ''}</span>
							</div>
						</div>
						<span class="text-sm font-bold" title={String(row.count)} data-count={row.count} data-kind={row.kind} data-unit={row.unit} onBeforeUpdate={countFrom} onAfterUpdate={countTo}>{row.shown}</span>
					</div>
					<div class="text-fg-muted border-l border-edge-strong pl-3 relative flex flex-row justify-start items-center" hidden={!shares}>
						<span data-count={row.percent} data-kind="percent" onBeforeUpdate={countFrom} onAfterUpdate={countTo}>{`${row.percent.toFixed(0)}%`}</span>
					</div>
				</div>
			} @empty {
				<div class="no-rows text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px">{t('message.no-data-available')}</div>
			}
		</div>
	</div>
}
