// Written by scripts/team-pages.mjs from pages/boards/[boardId]/design/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Designer } from '#components/boards/designer.tsrx';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { t } from '#lib/i18n.ts';
import { loadDesign } from '#server/pages/boards.ts';
import { loadShell } from '#server/shell.ts';

/** /boards/:boardId/design: the board is laid out here. */
export default function BoardDesign({ params, url }: PageProps<{ boardId: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const home = `${params.teamId ? `/teams/${params.teamId}` : ''}/boards`;
	const boardId = params.boardId;
	const shell = computed(async () => loadShell(`${home}/${boardId}/design`, search));
	const view = computed(async () => loadDesign(boardId, home, search));
	@try {
		<Shell shell={shell}>
			<title>{`${view.title} | Umami`}</title>
			<PageBody><Designer view={view} /></PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
