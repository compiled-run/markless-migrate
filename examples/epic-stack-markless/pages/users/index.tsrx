import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ErrorBoundary } from '../../components/error-boundary.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { SearchBar } from '../../components/search-bar.tsrx';
import { answer } from '../../lib/answer.ts';
import { imgSet, userImgSrc } from '../../lib/img.ts';
import { load } from '../../lib/load.ts';

/** The original's app/routes/users/index.tsx: user search, re-run as the box is typed in. */
export default function Users({ url, http }: PageProps) @{
	let searches = state(0);
	const page = computed(async () => {
		searches;
		return load('users', url);
	});
	if (page.status !== 200 || page.cookies.length) answer(http, page);

	@try {
		<Layout root={page.root} searchBar={false}>
			@if (page.data) {
				<div class="container mt-36 mb-48 flex flex-col items-center justify-center gap-6">
					<h1 class="text-h1">Epic Notes Users</h1>
					<div
						class="w-full max-w-[700px]"
						onSubmit={(event) => {
							// The router leaves a search for what is already shown alone; the original asks the server again.
							const search = new FormData(event.target as HTMLFormElement).get('search');
							if (search === new URLSearchParams(location.search).get('search')) searches++;
						}}
					>
						<SearchBar id="users-search" status="idle" value={page.data.search} autoFocus autoSubmit />
					</div>
					<main>
						@if (page.data.users.length) {
							<ul class="flex w-full flex-wrap items-center justify-center gap-4 delay-200">
								@for (const user of page.data.users; key user.id) {
									<li>
										<a
											href={`/users/${user.username}`}
											class="bg-muted flex h-36 w-44 flex-col items-center justify-center rounded-lg px-5 py-3"
											aria-label={`${user.name || user.username} profile`}
										>
											<picture>
												<source width="256" height="256" srcset={imgSet(userImgSrc(user.imageObjectKey), 256, 256).sources[0]!.srcset} sizes="256px" type="image/avif" />
												<source width="256" height="256" srcset={imgSet(userImgSrc(user.imageObjectKey), 256, 256).sources[1]!.srcset} sizes="256px" type="image/webp" />
												<img
													width="256"
													height="256"
													loading="lazy"
													decoding="async"
													fetchpriority="low"
													src={imgSet(userImgSrc(user.imageObjectKey), 256, 256).src}
													alt={user.name ?? user.username}
													class="size-16 rounded-full"
													style="background-repeat:no-repeat"
												/>
											</picture>
											@if (user.name) {
												<span class="text-body-md w-full overflow-hidden text-center text-ellipsis whitespace-nowrap">{user.name}</span>
											}
											<span class="text-body-sm text-muted-foreground w-full overflow-hidden text-center text-ellipsis">{user.username}</span>
										</a>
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
