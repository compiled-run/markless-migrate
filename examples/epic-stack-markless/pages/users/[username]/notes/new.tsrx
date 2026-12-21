import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Layout } from '../../../../components/layout.tsrx';
import { NoteEditor } from '../../../../components/note-editor.tsrx';
import { NotesLayout } from '../../../../components/notes-layout.tsrx';
import { answer } from '../../../../lib/answer.ts';
import { pageData } from '../../../../server/page-data.ts';
import { noteNewLoader } from '../../../../server/pages/notes.ts';

/** The original's app/routes/users/$username/notes/new.tsx inside its notes layout. */
export default function NoteNew({ url, params, http }: PageProps<{ username: string }>) @{
	const page = computed(async () => pageData(noteNewLoader, url, params));
	if (page.status !== 200 || page.cookies.length) answer(http.response, page);

	@try {
		<Layout root={page.root}>
			@if (page.data) {
				<NotesLayout owner={page.data.owner} isOwner={page.root.user?.id === page.data.owner.id} active="new">
					<NoteEditor note={null} action={`/users/${page.params.username}/notes/new`} />
				</NotesLayout>
			} @else {
				<div class="text-h2 container flex items-center justify-center p-20">
					@if (page.status === 404) {
						<p>No user with the username "{page.params.username}" exists</p>
					} @else {
						<p>{page.status} {page.error}</p>
					}
				</div>
			}
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
