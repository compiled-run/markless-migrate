import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Designer } from '#components/boards/designer.tsrx';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { t } from '#lib/i18n.ts';
import { loadDashboardDesign } from '#server/pages/boards.ts';
import { loadShell } from '#server/shell.ts';

/** /dashboard/edit: the dashboard is laid out here. */
export default function DashboardDesign({ url }: PageProps) @{
	const search = computed(() => url.search);
	const shell = computed(async () => loadShell('/dashboard/edit', search));
	const view = computed(async () => loadDashboardDesign(search));
	@try {
		<Shell shell={shell}>
			<title>{`${t('label.dashboard')} | Umami`}</title>
			<PageBody><Designer view={view} /></PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
