import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Layout } from '../../../../components/layout.tsrx';
import { NotesLayout } from '../../../../components/notes-layout.tsrx';
import { answer } from '../../../../lib/answer.ts';
import { pageData } from '../../../../server/page-data.ts';
import { notesLoader } from '../../../../server/pages/notes.ts';

/** The original's app/routes/users/$username/notes/index.tsx inside its notes layout. */
export default function NotesIndex({ url, params, http }: PageProps<{ username: string }>) @{
	const page = computed(async () => pageData(notesLoader, url, params));
	if (page.status !== 200 || page.cookies.length) answer(http.response, page);

	@try {
		<Layout root={page.root}>
			@if (page.data) {
				<NotesLayout owner={page.data.owner} isOwner={page.root.user?.id === page.data.owner.id} active="">
					<div class="container pt-12">
						<p class="text-body-md">Select a note</p>
					</div>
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
