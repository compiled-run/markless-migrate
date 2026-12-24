import { lucide } from '@markless/ui';
import type { Step } from '../../server/pages/conversions.ts';
import { t } from '../../lib/i18n.ts';

/** The one step of a goal or the steps of a funnel, each with how many took it. */
export function Steps({ of, steps }: { of: 'goals' | 'funnels'; steps: readonly Step[] }) @{
	<div class="text-sm grid gap-[var(--zen-gap)]">
		@for (const step of steps; key step.key) {
			<div class={of === 'funnels' ? 'funnel-step grid gap-6' : 'contents'} data-step={step.key}>
				<div class="flex flex-col items-center relative" hidden={of !== 'funnels'}><div class="step-number">{step.key + 1}</div><div class="step-line-up" hidden={step.key === 0}></div></div>
				<div class="flex flex-col gap-[var(--zen-gap)]">
					<div class="flex flex-row justify-between items-center gap-[var(--zen-gap)] text-fg-muted"><span>{step.did}</span><span>{t('label.conversion-rate')}</span></div>
					<div class="flex flex-row justify-between items-center gap-[var(--zen-gap)]">
						<div class="flex flex-col gap-1">
							<div class="flex flex-row items-center gap-[var(--zen-gap)]"><span class="inline-flex shrink-0" hidden={!step.isPage}><lucide.file class="w-4 h-4" /></span><span class="bolt" hidden={step.isPage}></span><span>{step.value}</span></div>
							<div class="text-fg-muted" style="padding-left:28px;white-space:pre-line" hidden={!step.filters}>{step.filters}</div>
						</div>
						<div class="flex flex-row items-center gap-[var(--zen-gap)]">
							<div class="change px-2 py-1 self-start flex flex-row items-center gap-2" data-look={step.lost === '0' ? 'good' : 'bad'} title={step.lostPart} hidden={!step.lost}><span class="change-way inline-flex items-center justify-center shrink-0" data-way={step.lost === '0' ? '' : 'down'}><lucide.arrowright class="w-4 h-4" /></span><span>{step.lost}</span></div>
							<lucide.user class="w-4 h-4 shrink-0" />
							<span title={step.title}>{step.count}</span>
						</div>
					</div>
					<div class="flex flex-row items-center gap-6">
						<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(step.part * 100)} aria-label={step.value}><div style={`width:${step.part * 100}%`}></div></div>
						<div class="flex flex-row justify-end" style={of === 'funnels' ? 'min-width:90px' : undefined}><span class="font-bold text-4xl">{step.percent}</span></div>
					</div>
				</div>
			</div>
		}
	</div>
}
