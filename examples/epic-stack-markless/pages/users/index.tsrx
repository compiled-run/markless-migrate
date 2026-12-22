import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ErrorBoundary } from '../../components/error-boundary.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { UserCard } from '../../components/user-card.tsrx';
import { SearchBar } from '../../components/search-bar.tsrx';
import { answer } from '../../lib/answer.ts';
import { onAgain } from '../../lib/again.ts';
import { load } from '../../lib/load.ts';

/** The original's app/routes/users/index.tsx: user search, re-run as the box is typed in. */
export default function Users({ url, http }: PageProps) @{
	let reloads = state(0);
	const page = computed(async () => {
		reloads;
		return load('users', url);
	});
	if (page.status !== 200 || page.cookies.length) answer(http, page);

	@try {
		<Layout root={page.root} searchBar={false}>
			@if (page.data) {
				<div class="container mt-36 mb-48 flex flex-col items-center justify-center gap-6">
					<h1 class="text-h1">Epic Notes Users</h1>
					<div class="w-full max-w-[700px]" attach={() => onAgain(() => reloads++)}>
						<SearchBar id="users-search" status="idle" value={page.data.search} autoFocus autoSubmit />
					</div>
					<main>
						@if (page.data.users.length) {
							<ul class="flex w-full flex-wrap items-center justify-center gap-4 delay-200">
								@for (const user of page.data.users; key user.id) {
									<li>
										<UserCard username={user.username} name={user.name ?? ''} imageObjectKey={user.imageObjectKey ?? ''} />
									</li>
								}
							</ul>
						} @else {
							<p>No users found</p>
						}
					</main>
				</div>
			} @else {
				<ErrorBoundary status={page.status} message={page.error ?? ''} />
			}
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
