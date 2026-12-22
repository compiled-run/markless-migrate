import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import sprite from '../../../../../assets/sprite.svg?url';
import { Layout } from '../../../../../components/layout.tsrx';
import { NotesLayout } from '../../../../../components/notes-layout.tsrx';
import { answer } from '../../../../../lib/answer.ts';
import { send, spinLater } from '../../../../../lib/forms.ts';
import { imgSet, noteImgSrc } from '../../../../../lib/img.ts';
import { onAgain } from '../../../../../lib/again.ts';
import { load } from '../../../../../lib/load.ts';
import { buttonClass } from '../../../../../lib/ui.ts';
import { userHasPermission } from '../../../../../lib/user.ts';

const toolbarClass =
	'absolute bottom-3 inset-x-3 flex items-center gap-2 rounded-lg bg-muted/80 p-4 pl-5 shadow-xl shadow-accent backdrop-blur-xs md:gap-4 md:pl-7 justify-end';

/** The original's app/routes/users/$username/notes/$noteId.tsx inside its notes layout. */
export default function Note({ url, params, http }: PageProps<{ username: string; noteId: string }>) @{
	let reloads = state(0);
	const page = computed(async () => {
		reloads;
		return load('note', url, params);
	});
	if (page.status !== 200 || page.cookies.length) answer(http, page);
	let deleting = state<'idle' | 'sending' | 'pending'>('idle');

	@try {
		<Layout root={page.root}>
			@if (page.data) {
				<NotesLayout owner={page.data.owner} isOwner={page.root.user?.id === page.data.owner.id} active={page.params.noteId ?? ''}>
					@if (page.data.note) {
						<section class="absolute inset-0 flex flex-col px-10" aria-labelledby="note-title" tabindex="-1" attach={(section) => section.focus()}>
							<h2 id="note-title" class="text-h2 mb-2 pt-12 lg:mb-6" attach={() => onAgain(() => reloads++)}>{page.data.note.title}</h2>
							<div
								class={`${userHasPermission(page.root.user, page.root.user?.id === page.data.note.ownerId ? 'delete:note:own' : 'delete:note:any') || page.root.user?.id === page.data.note.ownerId ? 'pb-24' : 'pb-12'} overflow-y-auto`}
							>
								<ul class="flex flex-wrap gap-5 py-5">
									@for (const image of page.data.note.images; key image.id) {
										<li>
											<a href={noteImgSrc(image.objectKey)}>
												<picture>
													<source width="512" height="512" srcset={imgSet(noteImgSrc(image.objectKey), 512, 512).sources[0]!.srcset} sizes="512px" type="image/avif" />
													<source width="512" height="512" srcset={imgSet(noteImgSrc(image.objectKey), 512, 512).sources[1]!.srcset} sizes="512px" type="image/webp" />
													<img
														width="512"
														height="512"
														loading="lazy"
														decoding="async"
														fetchpriority="low"
														src={imgSet(noteImgSrc(image.objectKey), 512, 512).src}
														alt={image.altText ?? ''}
														class="size-32 rounded-lg object-cover"
														style="background-repeat:no-repeat"
													/>
												</picture>
											</a>
										</li>
									}
								</ul>
								<p class="text-sm whitespace-break-spaces md:text-lg">{page.data.note.content}</p>
							</div>
							@if (userHasPermission(page.root.user, page.root.user?.id === page.data.note.ownerId ? 'delete:note:own' : 'delete:note:any') || page.root.user?.id === page.data.note.ownerId) {
								<div class={toolbarClass}>
									<span class="text-foreground/90 text-sm max-[524px]:hidden">
										<span class="inline-flex items-center gap-1.5">
											<svg class="size-[1em] inline self-center scale-125">
												<use href={`${sprite}#clock`} />
											</svg>
											{page.data.timeAgo} ago
										</span>
									</span>
									<div class="grid flex-1 grid-cols-2 justify-end gap-2 min-[525px]:flex md:gap-4">
										@if (userHasPermission(page.root.user, page.root.user?.id === page.data.note.ownerId ? 'delete:note:own' : 'delete:note:any')) {
											<form
												id="delete-note"
												novalidate
												action={`/users/${page.params.username}/notes/${page.params.noteId}`}
												method="post"
												onSubmit={async (event) => {
													event.preventDefault();
													deleting = 'sending';
													const calledOff = spinLater(() => (deleting = 'pending'));
													try {
														await send(event.target as HTMLFormElement, event.submitter);
													} finally {
														calledOff();
														deleting = 'idle';
													}
												}}
											>
												<input type="hidden" name="noteId" value={page.data.note.id} />
												<button
													data-slot="button"
													class={buttonClass('destructive', undefined, 'flex justify-center gap-4 w-full max-md:aspect-square max-md:px-0')}
													type="submit"
													name="intent"
													value="delete-note"
													disabled={deleting !== 'idle'}
												>
													<div>
														<span class="inline-flex items-center gap-1.5">
															<svg class="size-[1em] inline self-center scale-125 max-md:scale-150">
																<use href={`${sprite}#trash`} />
															</svg>
															<span class="max-md:hidden">Delete</span>
														</span>
													</div>
													@if (deleting === 'pending') {
														<div role="status" class="inline-flex size-6 items-center justify-center">
															<svg class="size-[1em] inline self-center animate-spin">
																<title>loading</title>
																<use href={`${sprite}#update`} />
															</svg>
														</div>
													}
												</button>
											</form>
										}
										<a data-slot="button" class={buttonClass(undefined, undefined, 'min-[525px]:max-md:aspect-square min-[525px]:max-md:px-0')} href={`/users/${page.params.username}/notes/${page.params.noteId}/edit`}>
											<span class="inline-flex items-center gap-1.5">
												<svg class="size-[1em] inline self-center scale-125 max-md:scale-150">
													<use href={`${sprite}#pencil-1`} />
												</svg>
												<span class="max-md:hidden">Edit</span>
											</span>
										</a>
									</div>
								</div>
							}
						</section>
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
