import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { TestConsole } from '#components/test-console.tsrx';
import { t } from '#lib/i18n.ts';
import { loadConsole } from '#server/pages/console.ts';
import { loadShell } from '#server/shell.ts';

/** /console/:websiteId: empty unless the server is started with ENABLE_TEST_CONSOLE. */
export default function ConsolePage({ params, url }: PageProps<{ websiteId: string }>) @{
	const search = computed(() => url.search);
	const websiteId = params.websiteId;
	const shell = computed(async () => loadShell('/console', ''));
	const views = computed(async () => loadConsole(websiteId, search));
	@try {
		<Shell shell={shell}>
			<title>Test Console | Umami</title>
			<PageBody>
				<div class="contents">
					@for (const view of views; key view.websiteId) {
						<TestConsole view={view} />
					}
				</div>
			</PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
