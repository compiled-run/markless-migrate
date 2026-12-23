// Written by scripts/team-pages.mjs from pages/boards/[boardId]/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Board } from '#components/boards/board-view.tsrx';
import { CloneButton } from '#components/boards/clone-button.tsrx';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { t } from '#lib/i18n.ts';
import { loadBoard } from '#server/pages/boards.ts';
import { loadShell } from '#server/shell.ts';

/** /boards/:boardId, and the same under a team. */
export default function BoardPage({ params, url }: PageProps<{ boardId: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const home = `${params.teamId ? `/teams/${params.teamId}` : ''}/boards`;
	const boardId = params.boardId;
	const shell = computed(async () => loadShell(`${home}/${boardId}`, search));
	const view = computed(async () => loadBoard(boardId, home, search));
	@try {
		<Shell shell={shell}>
			<title>{`${view.name} | Umami`}</title>
			<PageBody><Board view={view}><div hidden={!view.canClone}><CloneButton form={view.form} /></div></Board></PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
