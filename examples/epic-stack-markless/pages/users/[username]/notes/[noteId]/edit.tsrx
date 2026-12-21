import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Layout } from '../../../../../components/layout.tsrx';
import { NoteEditor } from '../../../../../components/note-editor.tsrx';
import { NotesLayout } from '../../../../../components/notes-layout.tsrx';
import { answer } from '../../../../../lib/answer.ts';
import { pageData } from '../../../../../server/page-data.ts';
import { noteEditLoader } from '../../../../../server/pages/notes.ts';

/** The original's app/routes/users/$username/notes/$noteId_.edit.tsx inside its notes layout. */
export default function NoteEdit({ url, params, http }: PageProps<{ username: string; noteId: string }>) @{
	const page = computed(async () => pageData(noteEditLoader, url, params));
	if (page.status !== 200 || page.cookies.length) answer(http.response, page);

	@try {
		<Layout root={page.root}>
			@if (page.data) {
				<NotesLayout owner={page.data.owner} isOwner={page.root.user?.id === page.data.owner.id} active={page.params.noteId ?? ''}>
					@if (page.data.note) {
						<NoteEditor note={page.data.note} action={`/users/${page.params.username}/notes/${page.params.noteId}/edit`} />
					} @else {
						<div class="text-h2 container flex items-center justify-center p-20">
							<p>No note with the id "{page.params.noteId}" exists</p>
						</div>
					}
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
