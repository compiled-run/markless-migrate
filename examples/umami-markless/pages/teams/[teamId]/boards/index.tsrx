// Written by scripts/team-pages.mjs from pages/boards/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { BoardList } from '#components/boards/board-list.tsrx';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { t } from '#lib/i18n.ts';
import { loadBoards, loadNewBoard } from '#server/pages/boards.ts';
import { loadShell } from '#server/shell.ts';

/** /boards, and /teams/:teamId/boards. */
export default function Boards({ params, url }: PageProps<{ teamId?: string }>) @{
	const search = computed(() => url.search);
	const teamId = params.teamId ?? '';
	const home = `${params.teamId ? `/teams/${params.teamId}` : ''}/boards`;
	const shell = computed(async () => loadShell(home, search));
	const view = computed(async () => loadBoards(teamId, search));
	const form = computed(async () => loadNewBoard(teamId));
	@try {
		<Shell shell={shell}>
			<title>{`${t('label.boards')} | Umami`}</title>
			<PageBody><BoardList view={view} form={form} /></PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
