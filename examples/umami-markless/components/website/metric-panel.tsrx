import { computed, state } from '@markless/core';
import { lucide, tabs } from '@markless/ui';
import type { MetricRow } from '../../server/metric-rows.ts';
import { go } from '../../lib/address.ts';
import { fullView } from '../../lib/view.tsrx';
import { t } from '../../lib/i18n.ts';
import { loadRows } from '../../lib/rows.ts';
import { button, card, tab as tabLook } from '../../lib/ui.ts';
import { Dots } from '../loading.tsrx';
import { MetricList } from './metric-list.tsrx';

type Panel = { readonly key: string; readonly title: string; readonly tabs: readonly { readonly type: string; readonly label: string; readonly column: string }[]; readonly rows: readonly MetricRow[] };

/** One card of lists. The first list comes with the page; another tab's is asked for when it is opened. */
export function MetricPanel({ panel, websiteId, path, search }: { panel: Panel; websiteId: string; path: string; search: string }) @{
	const full = fullView();
	const first = computed(() => panel.tabs[0]!.type);
	let chosen = state('');
	const type = computed(() => chosen || first);
	const column = computed(() => panel.tabs.find((one) => one.type === type)?.column ?? '');
	const other = computed(async ({ signal }) => (chosen && chosen !== first ? (await loadRows({ website: websiteId, type: chosen, path, query: search }, signal)).rows : null));
	const rows = computed(() => other ?? panel.rows);
	const none = computed(() => (other ?? panel.rows).length === 0);
	<div class={card}>
		<h2 class="font-semibold tracking-tight text-2xl">{panel.title}</h2>
		<tabs.root value={type} onChange={(next: string) => (chosen = next)} class="relative w-full gap-6 flex flex-col">
			<tabs.list class="tab-line relative flex items-center gap-6 border-b border-edge" aria-label={panel.title}>
				@for (const one of panel.tabs; key one.type) {
					<tabs.trigger value={one.type} class={tabLook}>{one.label}</tabs.trigger>
				}
			</tabs.list>
			<div class="panel-body p-2 grid" style="align-content:start">
				@try {
					<div>
						<div hidden={none}><MetricList rows={rows} title={column} metric={t('label.visitors')} /></div>
						<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px;margin-top:-8px" hidden={!none}>{t('message.no-data-available')}</div>
						<div class="pt-4 flex flex-row justify-center items-end" hidden={none}>
							<button type="button" class={button('quiet')} onClick={() => {
								full.over = new URLSearchParams(location.search).get('view') ?? '';
								full.type = type;
								go({ view: type });
							}}><span class="flex flex-row items-center gap-2"><lucide.maximize class="w-4 h-4" />{t('label.more')}</span></button>
						</div>
					</div>
				} @pending {
					<Dots />
				} @catch {
					<p role="alert">{t('message.error')}</p>
				}
			</div>
		</tabs.root>
	</div>
}
