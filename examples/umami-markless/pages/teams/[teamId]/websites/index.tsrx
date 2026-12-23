// Written by scripts/team-pages.mjs from pages/websites/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { CardsButton, Pager, SearchField } from '#components/data-grid.tsrx';
import { PageBody, PageHeader } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteAdd } from '#components/websites/website-add.tsrx';
import { WebsitesTable } from '#components/websites/websites-table.tsrx';
import { t } from '#lib/i18n.ts';
import { card } from '#lib/ui.ts';
import { loadWebsites } from '#server/pages/websites.ts';
import { loadShell } from '#server/shell.ts';

/** /websites, and /teams/:teamId/websites. */
export default function Websites({ params, url }: PageProps<{ teamId?: string }>) @{
	const search = computed(() => url.search);
	const teamId = params.teamId ?? '';
	const shell = computed(async () => loadShell(teamId ? `/teams/${teamId}/websites` : '/websites', search));
	const view = computed(async () => loadWebsites(teamId, search));
	@try {
		<Shell shell={shell}>
			<title>{`${t('label.websites')} | Umami`}</title>
			<PageBody>
				<div class="m-2 flex flex-col gap-6">
					<PageHeader title={t('label.websites')}>
						@if (view.canAdd) {
							<WebsiteAdd teamId={view.teamId} />
						}
					</PageHeader>
					<div class={card}>
						<div class="flex flex-col gap-4" style="min-height:300px" data-grid data-cards={view.cards ? '' : undefined}>
							<div class="flex flex-row flex-wrap items-center gap-[var(--zen-gap)]">
								<div class="grid-search"><SearchField value={view.search} /></div>
								<div class="grid-actions"><CardsButton /></div>
							</div>
							<div style="display:grid;grid-template-columns:minmax(0, 1fr);overflow-x:auto" hidden={!!view.empty}>
								<WebsitesTable rows={view.rows} sorted={view.sorted} canEdit={view.canEdit} />
							</div>
							<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px;flex-grow:1" hidden={!view.empty}>{view.empty}</div>
							<Pager pager={view.pager} />
						</div>
					</div>
				</div>
			</PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
