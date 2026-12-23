import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { OwnBoard } from '#components/boards/dashboard.tsrx';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { t } from '#lib/i18n.ts';
import { loadDashboard } from '#server/pages/boards.ts';
import { loadShell } from '#server/shell.ts';

/** /dashboard: a visitor's own board. */
export default function Dashboard({ url }: PageProps) @{
	const search = computed(() => url.search);
	const shell = computed(async () => loadShell('/dashboard', search));
	const view = computed(async () => loadDashboard(search));
	@try {
		<Shell shell={shell}>
			<title>{`${t('label.dashboard')} | Umami`}</title>
			<PageBody><OwnBoard view={view} /></PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
