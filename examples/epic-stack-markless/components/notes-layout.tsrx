import type { Children } from '@markless/core';
import { Link } from '@markless/router';
import sprite from '../assets/sprite.svg?url';
import { imgSet, userImgSrc } from '../lib/img.ts';

const linkClass = 'line-clamp-2 block rounded-l-full py-2 pl-8 pr-6 text-base lg:text-xl';

type Owner = {
	readonly id: string;
	readonly name: string | null;
	readonly username: string;
	readonly image: { readonly objectKey: string } | null;
	readonly notes: ReadonlyArray<{ readonly id: string; readonly title: string }>;
};

/**
 * The original's app/routes/users/$username/notes/_layout.tsx: the owner, a link to a new note for the owner, the
 * list of notes with the open one marked, and the page beside it.
 */
export function NotesLayout({ owner, isOwner, active, children }: {
	readonly owner: Owner;
	readonly isOwner: boolean;
	/** The open note's id, `new`, or empty. */
	readonly active: string;
	readonly children?: Children;
}) @{
	const avatar = imgSet(userImgSrc(owner.image?.objectKey), 256, 256);

	<main class="container flex min-h-[400px] flex-1 px-0 pb-12 md:px-8">
		<div class="bg-muted grid w-full grid-cols-4 pl-2 md:container md:rounded-3xl md:pr-0">
			<div class="relative col-span-1">
				<div class="absolute inset-0 flex flex-col">
					<a href={`/users/${owner.username}`} class="bg-muted flex flex-col items-center justify-center gap-2 pt-12 pr-4 pb-4 pl-8 xl:flex-row xl:justify-start xl:gap-4">
						<picture>
							<source width="256" height="256" srcset={avatar.sources[0]!.srcset} sizes="256px" type="image/avif" />
							<source width="256" height="256" srcset={avatar.sources[1]!.srcset} sizes="256px" type="image/webp" />
							<img
								width="256"
								height="256"
								loading="lazy"
								decoding="async"
								fetchpriority="low"
								src={avatar.src}
								alt={owner.name ?? owner.username}
								class="size-16 rounded-full object-cover xl:size-24"
								style="background-repeat:no-repeat"
							/>
						</picture>
						<h1 class="text-center text-base font-bold md:text-lg lg:text-left lg:text-2xl">{owner.name ?? owner.username}'s Notes</h1>
					</a>
					<ul class="overflow-x-hidden overflow-y-auto pb-12">
						@if (isOwner) {
							<li class="p-1 pr-0">
								<a
									aria-current={active === 'new' ? 'page' : undefined}
									class={active === 'new' ? `${linkClass} bg-accent` : linkClass}
									href={`/users/${owner.username}/notes/new`}
								>
									<span class="inline-flex items-center gap-1.5">
										<svg class="size-[1em] inline self-center">
											<use href={`${sprite}#plus`} />
										</svg>
										New Note
									</span>
								</a>
							</li>
						}
						@for (const note of owner.notes; key note.id) {
							<li class="p-1 pr-0">
								<Link
									aria-current={active === note.id ? 'page' : undefined}
									class={active === note.id ? `${linkClass} bg-accent` : linkClass}
									href={`/users/${owner.username}/notes/${note.id}`}
									scroll={false}
								>
									{note.title}
								</Link>
							</li>
						}
					</ul>
				</div>
			</div>
			<div class="bg-accent relative col-span-3 md:rounded-r-3xl">{children}</div>
		</div>
	</main>
}
