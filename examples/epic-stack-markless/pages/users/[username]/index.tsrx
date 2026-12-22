import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import sprite from '../../../assets/sprite.svg?url';
import { Img } from '../../../components/img.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { answer } from '../../../lib/answer.ts';
import { postInPlace } from '../../../lib/forms.ts';
import { userImgSrc } from '../../../lib/img.ts';
import { onAgain } from '../../../lib/again.ts';
import { load } from '../../../lib/load.ts';
import { buttonClass } from '../../../lib/ui.ts';

/** The original's app/routes/users/$username/index.tsx: a user's profile. */
export default function Profile({ url, params, http }: PageProps<{ username: string }>) @{
	let reloads = state(0);
	const page = computed(async () => {
		reloads;
		return load('profile', url, params);
	});
	if (page.status !== 200 || page.cookies.length) answer(http, page);

	@try {
		<Layout root={page.root}>
			@if (page.data) {
				<div class="container mt-36 mb-48 flex flex-col items-center justify-center" attach={() => onAgain(() => reloads++)}>
					<div class="h-4"></div>
					<div class="bg-muted container flex flex-col items-center rounded-3xl p-12">
						<div class="relative w-52">
							<div class="absolute -top-40">
								<div class="relative">
									<Img src={userImgSrc(page.data.user.image?.objectKey)} alt={page.data.user.name ?? page.data.user.username} class="size-52 rounded-full object-cover" width={832} height={832} />
								</div>
							</div>
						</div>
						<div class="h-20"></div>
						<div class="flex flex-col items-center">
							<div class="flex flex-wrap items-center justify-center gap-4">
								<h1 class="text-h2 text-center">{page.data.user.name ?? page.data.user.username}</h1>
							</div>
							<p class="text-muted-foreground mt-2 text-center">Joined {page.data.userJoinedDisplay}</p>
							@if (page.data.user.id === page.root.user?.id) {
								<form action="/logout" method="post" class="mt-3" onSubmit={(event) => postInPlace(event)}>
									<button data-slot="button" class={buttonClass('link', 'pill')} type="submit">
										<span class="inline-flex items-center gap-1.5">
											<svg class="size-[1em] inline self-center scale-125 max-md:scale-150">
												<use href={`${sprite}#exit`} />
											</svg>
											Logout
										</span>
									</button>
								</form>
							}
							<div class="mt-10 flex gap-4">
								@if (page.data.user.id === page.root.user?.id) {
									<>
										<a data-slot="button" class={buttonClass(undefined, undefined)} href={`/users/${page.data.user.username}/notes`}>My notes</a>
										<a data-slot="button" class={buttonClass(undefined, undefined)} href="/settings/profile">Edit profile</a>
									</>
								} @else {
									<a data-slot="button" class={buttonClass(undefined, undefined)} href={`/users/${page.data.user.username}/notes`}>{page.data.user.name ?? page.data.user.username}'s notes</a>
								}
							</div>
						</div>
					</div>
				</div>
			} @else {
				<div class="text-h2 container flex items-center justify-center p-20">
					@if (page.status === 404) {
						<p>No user with the username "{page.params.username}" exists</p>
					} @else {
						<p>{`${page.status} ${page.error ?? ''}`}</p>
					}
				</div>
			}
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}
