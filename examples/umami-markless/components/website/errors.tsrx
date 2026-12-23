import { state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { Choice } from '../choice.tsrx';
import type { ErrorsView, IssueView, Totals } from '../../server/pages/errors.ts';
import { go } from '../../lib/address.ts';
import { api, errorText } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { button, card, label } from '../../lib/ui.ts';
import { BarChart } from '../charts/bar-chart.tsrx';
import { Choose } from '../choice.tsrx';
import { Grid } from '../grid.tsrx';
import { Combo } from '../combo.tsrx';
import { Controls } from './controls.tsrx';
import { MetricsBar } from './metrics-bar.tsrx';

type Field = { readonly name: string; readonly label: string; readonly value: string };
const CODE = 'font-mono text-sm font-medium bg-surface-sunken rounded p-1 whole-text';
const HEAD = 'font-semibold tracking-tight text-2xl';
const none: readonly Choice[] = [];
/** A filter changed: the first page of what is left, and no occurrence chosen. */
const narrow = (name: string, value: string) => void go({ [name]: value, page: undefined, occurrence: undefined }, true);

/** What went wrong in a site's pages. */
export function ErrorList({ view, search }: { view: ErrorsView; search: string }) @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<Controls controls={view.controls} search={search} />
		<ErrorTotals totals={view.totals} />
		<div class={card}>
			<h2 class={HEAD}>{view.title}</h2>
			<ErrorFilters website={view.site.id} issue="" fields={view.fields} status={view.status} statuses={view.statuses} />
			<div class="errors-list"><Grid grid={view.grid} /></div>
		</div>
	</div>
}

function ErrorTotals({ totals }: { totals: Totals }) @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<MetricsBar metrics={totals.metrics} />
		<div class={card}><BarChart chart={totals.chart} height={300} /></div>
	</div>
}

function ErrorFilters({ website, issue, fields, status = '', statuses = none }: { website: string; issue: string; fields: readonly Field[]; status?: string; statuses?: readonly Choice[] }) @{
	<div class={issue ? 'error-filters error-filters-few' : 'error-filters'}>
		<div hidden={!!issue} data-none={status ? undefined : ''}><Choose value={status} options={statuses} label={t('errorTracking.status')} width="100%" onChange={(next: string) => narrow('status', next)} /></div>
		@for (const field of fields; key field.name) {
			<Combo label={field.label} placeholder={t('errorTracking.all')} pick={true} of="error" type={field.name} eventName={issue} value={field.value} onChange={(value: string) => narrow(field.name, value)} />
		}
	</div>
}

/** One thing that went wrong: how often, when, and everything known of one of those times. */
export function ErrorIssue({ view, search }: { view: IssueView; search: string }) @{
	let busy = state(false);
	let failed = state('');
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<div class="flex flex-row mt-6"><a href={view.back.href} class="text-sm flex flex-row items-center gap-[var(--zen-gap)]"><lucide.arrowleft class="w-4 h-4" />{view.back.text}</a></div>
		<div class="border-b border-edge py-6 mb-6 grid cols" style="--cols:1fr;--cols-md:1fr 1fr">
			<div class="flex flex-row items-center gap-3"><h2 class="font-semibold tracking-tight text-lg md:text-2xl lg:text-3xl">{view.title}</h2><span class="badge" style="align-self:center" data-look={view.status.look}>{view.status.text}</span></div>
			<div class="flex flex-row flex-wrap justify-end items-center gap-2">
				@for (const one of view.actions; key one.status) {
					<button type="button" class={button()} disabled={busy} onClick={async () => {
						busy = true;
						failed = '';
						try {
							await api.patch(`/websites/${view.site.id}/errors/${view.id}`, { status: one.status });
						} catch (error) {
							failed = errorText(error);
						} finally {
							busy = false;
						}
					}}>{one.label}</button>
				}
			</div>
		</div>
		<p role="alert" class="text-sm text-status-error" hidden={!failed}>{failed}</p>
		<Controls controls={view.controls} search={search} />
		<ErrorTotals totals={view.totals} />
		<div class={card}>
			<h2 class={HEAD}>{view.occurrences}</h2>
			<ErrorFilters website={view.site.id} issue={view.id} fields={view.fields} />
			<div class="errors-list"><Grid grid={view.grid} /></div>
		</div>
		@if (view.event) {
			<Occurrence event={view.event} />
		}
	</div>
}

function Occurrence({ event }: { event: NonNullable<IssueView['event']> }) @{
	<div class={card}>
		<h2 class={HEAD}>{event.title}</h2>
		<div class="flex flex-row flex-wrap items-center gap-[var(--zen-gap)] text-sm">
			<a href={event.session.href}>{event.session.text}</a>
			<a href={event.replay || undefined} class={event.replay ? '' : 'text-fg-muted'}>{event.replayText}</a>
		</div>
		<div class="flex flex-col gap-1"><span class={label}>{event.path.label}</span><span class="text-sm whole-text">{event.path.text}</span></div>
		<div class="grid gap-[var(--zen-gap)]" style="grid-template-columns:repeat(auto-fit, minmax(160px, 1fr))">
			@for (const one of event.facts; key one.key) {
				<div class="flex flex-col gap-1"><span class={label}>{one.label}</span><div class="flex flex-row items-center gap-3"><img src={one.icon || undefined} class="grid-icon" alt="" hidden={!one.icon} /><span class="text-sm whole-text">{one.text}</span></div></div>
			}
		</div>
		<span class="text-sm font-bold whole-text">{event.message}</span>
		<code class={CODE} style="white-space:pre-wrap">{event.stack}</code>
		<div class="flex flex-col gap-2" hidden={!event.tags}><span class={label}>{event.tagsText}</span><code class={CODE} style="white-space:pre-wrap">{event.tags}</code></div>
	</div>
}
