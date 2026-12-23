// Written by scripts/team-pages.mjs from pages/boards/[boardId]/edit/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { BoardSettings } from '#components/boards/board-edit.tsrx';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { t } from '#lib/i18n.ts';
import { loadBoardEdit } from '#server/pages/boards.ts';
import { loadShell } from '#server/shell.ts';

/** /boards/:boardId/edit: its name, what it is about, its share links. */
export default function BoardEdit({ params, url }: PageProps<{ boardId: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const home = `${params.teamId ? `/teams/${params.teamId}` : ''}/boards`;
	const boardId = params.boardId;
	const teamId = params.teamId ?? '';
	const shell = computed(async () => loadShell(`${home}/${boardId}/edit`, search));
	const view = computed(async () => loadBoardEdit(boardId, teamId));
	@try {
		<Shell shell={shell}>
			<title>{`${view.form.name} | Umami`}</title>
			<PageBody><BoardSettings view={view} /></PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
